import { type Message, messageTitle } from '@fgos/contracts';
import { basketAspectRatio, basketSvg, colors } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { FlatList, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { Action } from '../../../components/action';
import { Card, Grass, LineTop, LineWaiting, lineText, Rope } from '../../../components/line';
import { hang } from '../../../lib/hang';
import { useLine } from '../../../lib/use-line';

/** The messages of a family on the washing line, or with `archief` those that were taken down. */
export default function WashingLine() {
  const { familyId, archief } = useLocalSearchParams<{ familyId: string; archief?: string }>();
  const { line, problem, load, more, loadingMore } = useLine(
    familyId,
    archief ? 'archived' : 'submitted',
  );
  const { width, fontScale } = useWindowDimensions();
  const list = useRef<FlatList>(null);
  const newest = line?.messages[0]?.id;
  // Whoever just hung something up wants to see it hang.
  useEffect(() => {
    if (newest) list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [newest]);
  if (!line) return <LineWaiting problem={problem} retry={() => void load()} />;

  const { family, messages, nextCursor, drafts } = line;
  const writes = family.role !== 'reader' && family.status !== 'archived';
  const write = (messageId?: string) =>
    router.push({
      pathname: '/families/[familyId]/schrijven',
      params: { familyId, ...(messageId && { messageId }) },
    });
  const empty = archief
    ? 'Hier ligt niets.'
    : writes
      ? 'De lijn is nog leeg. Hang er als eerste iets aan, een foto is al genoeg.'
      : 'De lijn is nog leeg. Zodra iemand iets ophangt, zie je het hier.';

  return (
    <View style={styles.screen}>
      <FlatList
        ref={list}
        data={hang(messages, width >= 340 && fontScale <= 1.3)}
        keyExtractor={({ messages: [first] }) => first?.id ?? ''}
        renderItem={({ item }) => <Line {...item} />}
        ListHeaderComponent={
          <>
            <LineTop
              title={archief ? 'Van de lijn gehaald' : 'Wat hangt er aan de lijn?'}
              text={
                archief && 'Deze berichten zijn bewaard, maar komen niet meer in een nieuwe krant.'
              }
            />
            {problem && (
              <Text accessibilityRole="alert" style={lineText.problem}>
                {problem}
              </Text>
            )}
          </>
        }
        ListEmptyComponent={
          <View style={styles.line}>
            <Rope />
            <Text style={[lineText.body, styles.empty]}>{empty}</Text>
          </View>
        }
        ListFooterComponent={
          <View style={styles.footer}>
            {nextCursor && (
              <Action
                label="Oudere berichten"
                tone="secondary"
                busy={loadingMore}
                onPress={() => void more()}
              />
            )}
            {writes && drafts.length > 0 && <Basket drafts={drafts} open={write} />}
            {!archief && (
              <Action
                label="Vertalingen"
                tone="link"
                onPress={() =>
                  router.push({
                    pathname: '/families/[familyId]/vertalingen',
                    params: { familyId },
                  })
                }
              />
            )}
            {!archief && (
              <Action
                label="Van de lijn gehaald"
                tone="link"
                onPress={() =>
                  router.push({
                    pathname: '/families/[familyId]/waslijn',
                    params: { familyId, archief: '1' },
                  })
                }
              />
            )}
          </View>
        }
      />
      {writes && !archief && (
        <Grass>
          <Action label="Bericht ophangen" tone="primary" onPress={() => write()} />
        </Grass>
      )}
    </View>
  );
}

function Line({ place, messages }: { place: number; messages: Message[] }) {
  return (
    <View style={styles.line}>
      <Rope />
      <View style={styles.hung}>
        {messages.map((message, index) => (
          <Card
            key={message.id}
            message={message}
            place={place + index}
            small={messages.length > 1}
          />
        ))}
      </View>
    </View>
  );
}

function Basket({ drafts, open }: { drafts: Message[]; open: (id: string) => void }) {
  return (
    <View style={styles.basket}>
      <View accessible={false} importantForAccessibility="no-hide-descendants">
        <SvgXml xml={basketSvg} width={130} height={130 / basketAspectRatio} />
      </View>
      <Text accessibilityRole="header" style={lineText.heading}>
        Nog in jouw wasmand
      </Text>
      <Text style={lineText.body}>
        Alleen jij ziet {drafts.length === 1 ? 'dit klad' : 'deze kladjes'}.
      </Text>
      {drafts.map((draft) => (
        <View key={draft.id}>
          <Text style={lineText.body}>“{messageTitle(draft)}”</Text>
          <View style={styles.left}>
            <Action label="Verder schrijven" tone="link" onPress={() => open(draft.id)} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.noon },
  line: { paddingTop: 22, paddingBottom: 34 },
  hung: {
    width: '100%',
    maxWidth: 600,
    flexDirection: 'row',
    gap: 18,
    alignItems: 'flex-start',
    alignSelf: 'center',
    paddingHorizontal: 24,
  },
  empty: { paddingTop: 40, paddingHorizontal: 20 },
  footer: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    gap: 20,
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  basket: { gap: 6 },
  left: { alignItems: 'flex-start', marginLeft: -20 },
});
