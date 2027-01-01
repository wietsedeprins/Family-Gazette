import {
  type AssistanceSettings,
  assistanceSettingsSchema,
  describeMaker,
  describeMessageDay,
  describePhotos,
  describeProblem,
  describeSign,
  describeSource,
  languageName,
  messageSchema,
  type TranslatedMessage,
  translationFailures,
  translationListSchema,
  translationMaxLength,
  translationProblems,
  translationSchema,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Action } from '../../../components/action';
import { Photo } from '../../../components/line';
import { Plate, SignScreen, signText, SignWaiting } from '../../../components/sign';
import type { ApiClient, ApiResult } from '../../../lib/api-client';
import { useSession } from '../../../lib/session';
import { useLoaded } from '../../../lib/use-loaded';
import { useWaiting } from '../../../lib/use-waiting';

interface Board {
  row: TranslatedMessage;
  settings: AssistanceSettings;
}

/** One message with its translation below it. */
export default function BoardScreen() {
  const { familyId, messageId, locale } = useLocalSearchParams<{
    familyId: string;
    messageId: string;
    locale: string;
  }>();
  const { client } = useSession();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const [draft, setDraft] = useState<string>();
  const path = `/messages/${encodeURIComponent(messageId)}`;
  const read = useCallback(
    async (api: ApiClient): Promise<ApiResult<Board>> => {
      const [message, translations, settings] = await Promise.all([
        api.request(path, { schema: messageSchema }),
        api.request(`${path}/translations`, { schema: translationListSchema }),
        api.request(`/families/${encodeURIComponent(familyId)}/assistance`, {
          schema: assistanceSettingsSchema,
        }),
      ]);
      if (!message.ok) return message;
      if (!translations.ok) return translations;
      if (!settings.ok) return settings;
      const translation = translations.data.items.find((made) => made.locale === locale) ?? null;
      return {
        ok: true,
        data: { row: { message: message.data, translation }, settings: settings.data },
      };
    },
    [path, familyId, locale],
  );
  const { data, problem, load } = useLoaded(read);
  useWaiting(data?.row.translation?.status === 'queued', load);
  if (!data) return <SignWaiting problem={problem} retry={() => void load()} />;

  const { row, settings } = data;
  const { message, translation } = row;
  const sign = describeSign(row, locale);
  const may = message.canTranslate;
  const photo = message.media[0];

  const act = async (work: () => Promise<ApiResult<unknown>>) => {
    setBusy(true);
    const result = await work();
    setRefusal(result.ok ? undefined : describeProblem(result.status, translationProblems));
    if (result.ok) setDraft(undefined);
    await load();
    setBusy(false);
  };
  const ask = (again: boolean) => () =>
    client.request(`${path}/translations`, {
      method: 'POST',
      body: { targetLocales: [locale], again },
      schema: translationListSchema,
    });
  const change = (method: 'PATCH' | 'POST', step: string, body = {}) => {
    const { id, updatedAt } = translation ?? { id: '', updatedAt: '' };
    return () =>
      client.request(`/translations/${id}${step}`, {
        method,
        body: { ...body, updatedAt },
        schema: translationSchema,
      });
  };
  const askButton = (label: string, again: boolean) =>
    settings.externalAiEnabled && (
      <Action label={label} tone="night" busy={busy} onPress={() => void act(ask(again))} />
    );

  let below;
  if (!may || sign.tone === 'own' || translation?.status === 'queued') below = undefined;
  else if (draft !== undefined) {
    below = (
      <>
        <Action
          label="Bewaar mijn vertaling"
          tone="night"
          busy={busy}
          onPress={() => void act(change('PATCH', '', { body: draft }))}
        />
        <Action label="Toch niet" tone="link" onPress={() => setDraft(undefined)} />
      </>
    );
  } else if (!translation) below = askButton('Vertaal dit bericht', false);
  else if (translation.status === 'failed') below = askButton('Probeer opnieuw', false);
  else if (sign.tone === 'blue') {
    below = (
      <Action
        label="Schroef weer los"
        tone="link"
        busy={busy}
        onPress={() => void act(change('POST', '/withdraw'))}
      />
    );
  } else {
    below = (
      <>
        {translation.outdated ? (
          askButton('Opnieuw vertalen', true)
        ) : (
          <Action
            label="Schroef vast"
            tone="night"
            busy={busy}
            onPress={() => void act(change('POST', '/approve'))}
          />
        )}
        <View style={styles.links}>
          <Action
            label="Zelf verbeteren"
            tone="link"
            onPress={() => setDraft(translation.body ?? '')}
          />
          {!translation.outdated && settings.externalAiEnabled && (
            <Action
              label="Opnieuw vertalen"
              tone="link"
              busy={busy}
              onPress={() => void act(ask(true))}
            />
          )}
        </View>
      </>
    );
  }

  return (
    <SignScreen
      title={`In het ${languageName(locale)}`}
      text={photo ? undefined : `${message.authorName}, ${describeMessageDay(message)}`}
      problem={refusal ?? problem}
      below={below || undefined}
    >
      <View style={styles.wall}>
        {photo && draft === undefined && (
          <View style={styles.sender}>
            <Photo
              media={photo}
              size="display"
              label={describePhotos(message)}
              style={styles.window}
            />
            <Text style={[signText.onBrick, styles.flexible]}>
              <Text style={signText.strong}>{message.authorName}</Text>
              {'\n'}
              {describeMessageDay(message)}
            </Text>
          </View>
        )}
        {message.body !== '' && (
          <Plate tone="blue" by={describeSource(message)} language={message.sourceLocale}>
            {message.body}
          </Plate>
        )}
        {sign.tone === 'own' ? (
          <Text style={signText.onBrick}>{sign.label}.</Text>
        ) : draft !== undefined ? (
          <View>
            <Text style={[signText.strong, styles.label]}>Jouw vertaling</Text>
            <TextInput
              accessibilityLabel="Jouw vertaling"
              accessibilityLanguage={locale}
              multiline
              autoFocus
              maxLength={translationMaxLength}
              value={draft}
              onChangeText={setDraft}
              style={styles.input}
            />
          </View>
        ) : translation?.status === 'ready' ? (
          <Plate
            tone={sign.tone === 'blue' ? 'blue' : 'yellow'}
            by={describeMaker(translation)}
            language={locale}
          >
            {translation.body}
          </Plate>
        ) : (
          <Plate tone={sign.tone} by={languageName(locale)}>
            {sign.label}
          </Plate>
        )}
        {translation?.status === 'queued' && (
          <Text style={signText.onBrick}>Dit duurt meestal maar even.</Text>
        )}
        {translation?.status === 'failed' && (
          <Text style={signText.onBrick}>
            {translationFailures[translation.failure ?? 'unavailable']}
          </Text>
        )}
        {translation?.outdated && translation.status === 'ready' && (
          <Text style={signText.onBrick}>
            Het bericht veranderde nadat dit vertaald werd. Vertaal het opnieuw, of pas de vertaling
            zelf aan.
          </Text>
        )}
        {may && !settings.externalAiEnabled && (
          <Text style={signText.onBrick}>
            Hulp van buitenaf staat uit, dus er komen geen nieuwe vertalingen.
          </Text>
        )}
      </View>
    </SignScreen>
  );
}

const styles = StyleSheet.create({
  wall: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    gap: 22,
    paddingHorizontal: 18,
    paddingTop: 24,
    paddingBottom: 36,
  },
  flexible: { flex: 1 },
  sender: { flexDirection: 'row', gap: 14, alignItems: 'flex-end' },
  window: {
    width: 148,
    aspectRatio: 1,
    borderWidth: 10,
    borderBottomWidth: 20,
    borderColor: '#FFF4DF',
  },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  label: { paddingBottom: 8, color: colors.paper },
  input: {
    minHeight: 130,
    padding: 14,
    borderRadius: 6,
    backgroundColor: colors.paper,
    color: colors.night,
    fontFamily: 'NunitoSans_500Medium',
    fontSize: 19,
    lineHeight: 26,
    textAlignVertical: 'top',
  },
});
