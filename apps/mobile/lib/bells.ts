import {
  closingSchema,
  familyPageSchema,
  notificationPreferencesSchema,
  notificationTargetSchema,
} from '@fgos/contracts';
import { belfryColors } from '@fgos/design';
import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { z } from 'zod';
import type { ApiClient } from './api-client';
import { type FamilyDays, pageFor, planBells, planPrefix } from './bell-plan';
import { readBirthdays } from './calendar';
import { useSession } from './session';

/** `elsewhere` is a browser, or Expo Go on Android, where the library does not start. */
export type BellState = 'on' | 'ask' | 'off' | 'elsewhere';

const CHANNEL = 'default';
const ANSWERED = 'bells-asked';
/** More families than this are not worth the requests at every start. */
const MOST_FAMILIES = 20;

const isApp = Platform.OS === 'ios' || (Platform.OS === 'android' && !isRunningInExpoGo());
const load = async () => {
  if (!isApp) return undefined;
  const library = await import('expo-notifications');
  // Somebody who has the app open sees it too.
  library.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    await library.setNotificationChannelAsync(CHANNEL, {
      name: 'Family Gazette',
      importance: library.AndroidImportance.DEFAULT,
      lightColor: belfryColors.wall,
    });
  }
  return library;
};
type Library = NonNullable<Awaited<ReturnType<typeof load>>>;
let loading: ReturnType<typeof load> | undefined;
/** A phone without bells still has an app that works. */
const library = () => (loading ??= load().catch(() => undefined));

const stateOf = ({
  granted,
  canAskAgain,
}: {
  granted: boolean;
  canAskAgain: boolean;
}): BellState => (granted ? 'on' : canAskAgain ? 'ask' : 'off');

export async function bellState(): Promise<BellState> {
  const bells = await library();
  return bells ? stateOf(await bells.getPermissionsAsync()) : 'elsewhere';
}

/** The question of the phone itself. It asks it once, so we explain first. */
export async function askForBells(client: ApiClient): Promise<BellState> {
  await rememberAnswer();
  const bells = await library();
  if (!bells) return 'elsewhere';
  const state = stateOf(await bells.requestPermissionsAsync());
  if (state === 'on') await tuneBells(client);
  return state;
}

/** Whether somebody still has to hear our own question. */
export const isBellQuestionOpen = async (): Promise<boolean> =>
  (await bellState()) === 'ask' && (await SecureStore.getItemAsync(ANSWERED)) === null;
export const rememberAnswer = () => SecureStore.setItemAsync(ANSWERED, 'yes');

/** Rings in a moment, so there is time to put the phone down. */
export async function ringNow(seconds: number): Promise<void> {
  const bells = await library();
  await bells?.scheduleNotificationAsync({
    content: { title: 'Dit is de klok', body: 'Zo hoor je dat er iets te lezen of te vieren is.' },
    trigger: {
      type: bells.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds,
      channelId: CHANNEL,
    },
  });
}

let busy: Promise<void> = Promise.resolve();
/** One after the other, or two plans would get mixed up. A plan that fails leaves the last one. */
const inTurn = (work: () => Promise<void>): Promise<void> =>
  (busy = busy.then(work).catch(() => undefined));

/** Hangs the bells again. Call it after anything that changes what should ring. */
export const tuneBells = (client: ApiClient): Promise<void> =>
  inTurn(async () => {
    const bells = await library();
    if (!bells || (await bellState()) !== 'on') return;
    await registerPhone(bells, client);
    const wishes = await client.request('/me/notifications', {
      schema: notificationPreferencesSchema,
    });
    if (!wishes.ok) return;
    const families = await readDays(client);
    if (families) await hang(bells, planBells(families, wishes.data, new Date()));
  });

/** Nothing of this person rings here after signing out. */
const silence = (): Promise<void> =>
  inTurn(async () => {
    const bells = await library();
    if (!bells) return;
    await hang(bells, []);
    await bells.dismissAllNotificationsAsync();
  });

/** Nothing when part of it could not be read: half a plan would take bells away. */
async function readDays(client: ApiClient): Promise<FamilyDays[] | undefined> {
  const page = await client.request(`/families?limit=${MOST_FAMILIES}`, {
    schema: familyPageSchema,
  });
  if (!page.ok) return undefined;
  const all = await Promise.all(
    page.data.items.map(async (family) => {
      const [birthdays, closing] = await Promise.all([
        readBirthdays(client, family.id),
        client.request(`/families/${encodeURIComponent(family.id)}/closing`, {
          schema: closingSchema,
        }),
      ]);
      return birthdays.ok && closing.ok
        ? { family, birthdays: birthdays.data, closing: closing.data.closing }
        : undefined;
    }),
  );
  const known = all.filter((days) => days !== undefined);
  return known.length === all.length ? known : undefined;
}

async function hang(bells: Library, plan: ReturnType<typeof planBells>): Promise<void> {
  const wanted = new Set(plan.map(({ id }) => id));
  for (const { identifier } of await bells.getAllScheduledNotificationsAsync()) {
    if (identifier.startsWith(planPrefix) && !wanted.has(identifier)) {
      await bells.cancelScheduledNotificationAsync(identifier);
    }
  }
  for (const { id, title, body, at, target } of plan) {
    await bells.scheduleNotificationAsync({
      // The same name takes the place of the one that hangs there.
      identifier: id,
      content: { title, body, data: { ...target } },
      trigger: { type: bells.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  }
}

const projectSchema = z.object({ eas: z.object({ projectId: z.string().min(1) }) });
/** Only an app of our own can be reached by the server, and not the one that `pnpm dev:mobile` uses. */
const project = projectSchema.safeParse(Constants.expoConfig?.extra);
export const hearsServer = isApp && !isRunningInExpoGo() && project.success;

async function registerPhone(bells: Library, client: ApiClient): Promise<void> {
  if (!hearsServer || !project.success) return;
  try {
    const { projectId } = project.data.eas;
    const { data: token } = await bells.getExpoPushTokenAsync({ projectId });
    await client.request('/me/push-device', {
      method: 'PUT',
      body: { token },
      schema: z.undefined(),
    });
  } catch {
    // Without a network there is no address. The next start tries again, and the plan goes on.
  }
}

/** Keeps the plan up to date, and opens the right page after a tap. */
export function useBells(): void {
  const { client, signedIn } = useSession();
  useEffect(() => {
    if (!signedIn) {
      void silence();
      return;
    }
    void tuneBells(client);
    const coming = AppState.addEventListener('change', (state) => {
      if (state === 'active') void tuneBells(client);
    });
    let tapping: { remove(): void } | undefined;
    let ended = false;
    void library().then((bells) => {
      if (!bells || ended) return;
      const open = (response: ReturnType<Library['getLastNotificationResponse']>) => {
        if (!response) return;
        // Or the next start would open the same page again.
        bells.clearLastNotificationResponse();
        const target = notificationTargetSchema.safeParse(
          response.notification.request.content.data,
        );
        if (target.success) router.push(pageFor(target.data));
      };
      open(bells.getLastNotificationResponse());
      tapping = bells.addNotificationResponseReceivedListener(open);
    });
    return () => {
      ended = true;
      coming.remove();
      tapping?.remove();
    };
  }, [client, signedIn]);
}
