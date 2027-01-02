import {
  addressLine,
  describeOrder,
  describeProblem,
  editionName,
  isTravelling,
  noPrintsLeft,
  printHeadline,
  printsLeft,
  type PrintOrder,
  printOrderProblems,
  printOrderSchema,
  productionGroupNames,
  productionGroupOf,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Action } from '../../../components/action';
import { confirmStop } from '../../../components/house-screen';
import { kioskText } from '../../../components/kiosk';
import { Check, PlatformScreen, Stops, TicketFields } from '../../../components/platform';
import type { ApiClient } from '../../../lib/api-client';
import {
  newOrderKey,
  orderToShow,
  type PlatformOfEdition,
  readPlatform,
} from '../../../lib/prints';
import { useSession } from '../../../lib/session';
import { useLoaded } from '../../../lib/use-loaded';
import { useWaiting } from '../../../lib/use-waiting';

/** Where a finished gazette leaves on paper: how far it is, and a ticket for the next one. */
export default function Platform() {
  const { familyId, editionId, orderId } = useLocalSearchParams<{
    familyId: string;
    editionId: string;
    orderId?: string;
  }>();
  const insets = useSafeAreaInsets();
  const [again, setAgain] = useState(false);
  const read = useCallback(
    (api: ApiClient) => readPlatform(api, familyId, editionId),
    [familyId, editionId],
  );
  const { data, problem, load } = useLoaded(read);
  const order = data && orderToShow(data.orders, orderId);
  useWaiting(order ? isTravelling(order) : false, load);
  if (!data) {
    return (
      <PlatformScreen title={problem ? 'Het perron is even leeg' : 'Even kijken'} problem={problem}>
        <View style={styles.padded}>
          {problem ? (
            <Action label="Opnieuw proberen" tone="secondary" onPress={() => void load()} />
          ) : (
            <ActivityIndicator color={colors.night} size="large" />
          )}
        </View>
      </PlatformScreen>
    );
  }

  const { edition, orders } = data;
  const ordering = edition.canPrint && (!order || again);
  const show = (id: string) => {
    setAgain(false);
    router.setParams({ orderId: id });
  };
  if (ordering || !order) {
    return (
      <PlatformScreen
        key="ticket"
        title={`${editionName(edition)} staat op het perron`}
        text={edition.canPrint ? undefined : 'Er is nog geen afdruk besteld.'}
        problem={problem}
      >
        {edition.canPrint && (
          <Ticket
            data={data}
            ordered={async ({ id }) => {
              await load();
              show(id);
            }}
            {...(order && { cancel: () => setAgain(false) })}
          />
        )}
      </PlatformScreen>
    );
  }

  const others = orders.filter(({ id }) => id !== order.id);
  return (
    <PlatformScreen
      key={order.id}
      title={printHeadline(order)}
      text={describeOrder(order)}
      problem={problem}
    >
      {order.status === 'failed' && (
        <Text style={[kioskText.strong, styles.padded]}>
          De drukkerij kijkt wat er misliep. Aan de krant zelf is niets veranderd.
        </Text>
      )}
      <Stops order={order} />
      <View style={[styles.foot, { paddingBottom: insets.bottom + 22 }]}>
        <View style={styles.column}>
          <Facts key={order.id} order={order} load={load} />
          {others.length > 0 && (
            <View>
              <Text accessibilityRole="header" style={kioskText.heading}>
                Ook besteld
              </Text>
              {others.map((one) => {
                const group = productionGroupOf(one.status);
                return (
                  <Pressable
                    key={one.id}
                    accessibilityRole="button"
                    onPress={() => show(one.id)}
                    style={styles.other}
                  >
                    <Text style={[kioskText.strong, styles.link]}>
                      {one.recipient.displayName}, bestelling {one.number}
                    </Text>
                    <Text style={kioskText.body}>
                      {group ? productionGroupNames[group] : 'Geannuleerd'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          {edition.canPrint && (
            <Action label="Nog een kaartje" tone="lamp" onPress={() => setAgain(true)} />
          )}
        </View>
      </View>
    </PlatformScreen>
  );
}

/** Where it goes, how to follow it, and what can still be changed. */
function Facts({ order, load }: { order: PrintOrder; load: () => Promise<void> }) {
  const { client } = useSession();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const { id, address, tracking, notify, canCancel } = order;
  const change = async (path: string, method: 'PATCH' | 'POST', body?: unknown) => {
    setBusy(true);
    const result = await client.request(path, { method, body, schema: printOrderSchema });
    setRefusal(result.ok ? undefined : describeProblem(result.status, printOrderProblems));
    await load();
    setBusy(false);
  };
  const path = `/print-orders/${encodeURIComponent(id)}`;
  const trackingUrl = tracking?.url;
  return (
    <>
      {address && (
        <View>
          <Text style={kioskText.strong}>{address.name}</Text>
          <Text style={kioskText.body}>{addressLine(address)}</Text>
        </View>
      )}
      {tracking && (
        <View>
          <Text style={kioskText.strong}>{tracking.carrier ?? 'Het pakje'}</Text>
          {tracking.code && (
            <Text selectable style={kioskText.body}>
              Code {tracking.code}
            </Text>
          )}
          {trackingUrl && (
            <Action
              label="Volg het pakje"
              tone="link"
              onPress={() => void Linking.openURL(trackingUrl)}
            />
          )}
        </View>
      )}
      {notify !== null && isTravelling(order) && (
        <View style={styles.news}>
          <Check
            label="Laat me weten wanneer er iets verandert"
            checked={notify}
            onChange={(checked) => void change(path, 'PATCH', { notify: checked })}
          />
        </View>
      )}
      {canCancel && (
        <Action
          label="Bestelling annuleren"
          tone="link"
          busy={busy}
          onPress={() =>
            confirmStop(
              'Bestelling annuleren?',
              'Dan wordt er niets gedrukt. Je kunt later opnieuw bestellen.',
              'Annuleer ze',
              () => void change(`${path}/cancel`, 'POST'),
            )
          }
        />
      )}
      {refusal && (
        <Text accessibilityRole="alert" style={[kioskText.strong, styles.refusal]}>
          {refusal}
        </Text>
      )}
    </>
  );
}

/** A ticket with a stub to fill in. Sending it again after a hitch gives no second parcel. */
function Ticket(props: {
  data: PlatformOfEdition;
  ordered: (order: PrintOrder) => Promise<void>;
  cancel?: () => void;
}) {
  const { data, ordered, cancel } = props;
  const { edition, recipients, plan } = data;
  const left = plan ? printsLeft(plan) : 0;
  const insets = useSafeAreaInsets();
  const { client } = useSession();
  const [key] = useState(newOrderKey);
  const [chosen, setChosen] = useState<string>();
  const [copies, setCopies] = useState(1);
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const ready = recipients.filter((one) => one.address && !one.openOrderId);
  const first = ready.find(({ id }) => id === edition.recipient.id) ?? ready[0];
  const recipientId = chosen ?? first?.id ?? '';
  const book = edition.publicationType === 'yearbook';
  const order = async () => {
    setBusy(true);
    const result = await client.request(
      `/editions/${encodeURIComponent(edition.id)}/print-orders`,
      {
        method: 'POST',
        idempotencyKey: key,
        body: { recipientId, copies: Math.max(1, copies), notify },
        schema: printOrderSchema,
      },
    );
    setRefusal(result.ok ? undefined : describeProblem(result.status, printOrderProblems));
    if (result.ok) await ordered(result.data);
    setBusy(false);
  };
  return (
    <View style={[styles.office, { paddingBottom: insets.bottom + 26 }]}>
      <View style={styles.ticket}>
        <View style={styles.cover}>
          {edition.coverUrl && (
            <Image
              source={{ uri: edition.coverUrl, cacheKey: `${edition.id}-1` }}
              contentFit="cover"
              style={[styles.picture, { aspectRatio: book ? 1 : 210 / 297 }]}
            />
          )}
          <View style={styles.flexible}>
            <Text accessibilityRole="header" style={kioskText.heading}>
              {cancel ? 'Nog een kaartje' : `Stap op, ${book ? 'jaarboek' : 'krant'}`}
            </Text>
            <Text style={kioskText.body}>
              Neem een kaartje en {book ? 'het' : 'ze'} vertrekt op papier.
            </Text>
          </View>
        </View>
        <View style={styles.stub}>
          {plan && left === 0 ? (
            <>
              <Text style={kioskText.strong}>{noPrintsLeft(plan)}</Text>
              <Action
                label="Bekijk jullie abonnement"
                tone="night"
                onPress={() =>
                  router.push({
                    pathname: '/families/[familyId]/abonnement',
                    params: { familyId: edition.familyId },
                  })
                }
              />
            </>
          ) : (
            <>
              <TicketFields
                recipients={recipients}
                recipientId={recipientId}
                copies={copies}
                left={left}
                onRecipient={setChosen}
                onCopies={setCopies}
              />
              {first ? (
                <>
                  <Check
                    label="Mail me als ze vertrekt en aankomt"
                    checked={notify}
                    onChange={setNotify}
                  />
                  {refusal && (
                    <Text accessibilityRole="alert" style={[kioskText.strong, styles.refusal]}>
                      {refusal}
                    </Text>
                  )}
                  <Action
                    label="Bestel de afdruk"
                    tone="primary"
                    busy={busy}
                    onPress={() => void order()}
                  />
                  <Text style={kioskText.body}>
                    Dit adres ligt vast voor deze bestelling, ook als het later verandert.
                  </Text>
                </>
              ) : (
                <Text style={kioskText.strong}>
                  Nu kan niemand een afdruk krijgen: er is al een op komst, of het adres ontbreekt
                  nog.
                </Text>
              )}
            </>
          )}
        </View>
      </View>
      {cancel && <Action label="Toch niet" tone="linkOnDark" onPress={cancel} />}
    </View>
  );
}

const styles = StyleSheet.create({
  flexible: { flex: 1 },
  padded: { padding: 20 },
  foot: { flexGrow: 1, marginTop: 12, paddingTop: 20, backgroundColor: colors.paper },
  column: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    gap: 14,
    paddingHorizontal: 20,
  },
  news: { paddingTop: 8, borderTopWidth: 2, borderTopColor: colors.night },
  other: { minHeight: 52, justifyContent: 'center', paddingVertical: 6 },
  link: { textDecorationLine: 'underline' },
  refusal: { padding: 12, backgroundColor: colors.mailbox, color: colors.paper },
  office: {
    flexGrow: 1,
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 24,
    backgroundColor: colors.door,
  },
  ticket: { width: '100%', maxWidth: 600, alignSelf: 'center' },
  cover: { flexDirection: 'row', gap: 16, padding: 16, backgroundColor: colors.paper },
  picture: { width: 104 },
  stub: {
    gap: 16,
    padding: 16,
    borderTopWidth: 5,
    borderStyle: 'dotted',
    borderColor: colors.night,
    backgroundColor: colors.lamp,
  },
});
