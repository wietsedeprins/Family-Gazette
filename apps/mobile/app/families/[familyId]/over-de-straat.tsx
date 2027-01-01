import {
  chatDay,
  chatEnded,
  type ChatMessage,
  chatOffline,
  chatProblems,
  describeChatDay,
  describeProblem,
  describeReaders,
  describeSilence,
  describeUnread,
  type Media,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { z } from 'zod';
import { AcrossScreen, acrossText, Cobbles, useHouses } from '../../../components/across';
import { Action } from '../../../components/action';
import { Bubble, type BubbleActions } from '../../../components/bubble';
import { ChatComposer } from '../../../components/chat-composer';
import { confirmStop } from '../../../components/house-screen';
import { Photo } from '../../../components/line';
import { ReportSheet } from '../../../components/report-sheet';
import { pavement } from '../../../components/street-screen';
import { useSession } from '../../../lib/session';
import { type OpenChat, useChat } from '../../../lib/use-chat';

export default function AcrossTheStreet() {
  const { familyId } = useLocalSearchParams<{ familyId: string }>();
  const { chat, problem, load } = useChat(familyId);
  const { strip } = useHouses();
  if (chat) return <Chat chat={chat} />;
  return (
    <AcrossScreen title="Over de straat">
      <View style={[styles.waiting, { marginHorizontal: strip + 12 }]}>
        {problem ? (
          <>
            <Text accessibilityRole="alert" style={acrossText.body}>
              {problem}
            </Text>
            <Action label="Opnieuw proberen" tone="primary" onPress={() => void load()} />
          </>
        ) : (
          <ActivityIndicator color={colors.night} size="large" />
        )}
      </View>
    </AcrossScreen>
  );
}

function Chat({ chat }: { chat: OpenChat }) {
  const { feed, family, userId, members, limits } = chat;
  const { client } = useSession();
  const { strip } = useHouses();
  const { messages, room, older, newFrom, offline, ended } = useSyncExternalStore(
    feed.subscribe,
    feed.getState,
  );
  const [atNewest, setAtNewest] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [editing, setEditing] = useState<ChatMessage>();
  const [reporting, setReporting] = useState<ChatMessage>();
  const [photo, setPhoto] = useState<Media>();
  const [problem, setProblem] = useState<string>();

  // The list stands upside down, so it starts at the newest and older ones come in above.
  const newestFirst = useMemo(() => [...messages].reverse(), [messages]);
  const newest = newestFirst[0]?.id;
  useEffect(() => {
    const look = () => {
      if (atNewest && AppState.currentState === 'active') void feed.read();
    };
    look();
    const listener = AppState.addEventListener('change', look);
    return () => listener.remove();
  }, [feed, atNewest, newest]);

  const actions: BubbleActions = useMemo(
    () => ({
      onEdit: setEditing,
      onReport: setReporting,
      onPhoto: setPhoto,
      onDelete: ({ id }) =>
        confirmStop(
          'Dit bericht verwijderen?',
          'Niemand in de familie ziet het dan nog.',
          'Verwijder',
          () =>
            void client
              .request(`/chat/messages/${id}`, { method: 'DELETE', schema: z.undefined() })
              .then((result) => {
                const failed = !result.ok && result.status !== 404;
                setProblem(failed ? describeProblem(result.status, chatProblems) : undefined);
                return feed.look();
              }),
        ),
    }),
    [client, feed],
  );
  const loadOlder = async () => {
    if (!older || loadingOlder) return;
    setLoadingOlder(true);
    await feed.loadOlder();
    setLoadingOlder(false);
  };
  const stopEditing = useCallback(() => setEditing(undefined), []);

  const silence = describeSilence(room);
  const notice = problem ?? (offline ? chatOffline : undefined) ?? (ended ? undefined : silence);
  const count = feed.countNew();
  return (
    <KeyboardAvoidingView
      style={styles.flexible}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <AcrossScreen title="Over de straat" text={describeReaders(members)}>
        {ended || messages.length === 0 ? (
          <View style={[styles.waiting, { marginHorizontal: strip + 12 }]}>
            <Text style={[acrossText.body, styles.centered]}>
              {ended ? chatEnded : 'Het is nog stil in de straat.'}
            </Text>
          </View>
        ) : (
          <FlatList
            inverted
            data={newestFirst}
            keyExtractor={({ id }) => id}
            renderItem={({ item, index }) => {
              const before = newestFirst[index + 1];
              return (
                // One view: an upside down list would turn loose parts around.
                <View>
                  {(!before || chatDay(before.createdAt) !== chatDay(item.createdAt)) && (
                    <Text style={[acrossText.strong, styles.day, { marginHorizontal: strip }]}>
                      {describeChatDay(item.createdAt)}
                    </Text>
                  )}
                  {newFrom === item.sequence && count > 0 && (
                    <Text style={[acrossText.strong, styles.new]}>{describeUnread(count)}</Text>
                  )}
                  <Bubble
                    message={item}
                    mine={item.authorId === userId}
                    lit={feed.isNew(item)}
                    {...actions}
                  />
                </View>
              );
            }}
            extraData={newFrom}
            onScroll={({ nativeEvent }) => setAtNewest(nativeEvent.contentOffset.y < 80)}
            scrollEventThrottle={100}
            maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 80 }}
            onEndReached={() => void loadOlder()}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={styles.talk}
            ListFooterComponent={
              <>
                {family.role === 'family_admin' && !older && (
                  <Action
                    label="Meldingen"
                    tone="link"
                    onPress={() =>
                      router.push({
                        pathname: '/families/[familyId]/meldingen',
                        params: { familyId: family.id },
                      })
                    }
                  />
                )}
                {loadingOlder && <ActivityIndicator color={colors.night} style={styles.loading} />}
              </>
            }
          />
        )}
      </AcrossScreen>
      <Cobbles>
        {notice && (
          <Text accessibilityRole="alert" style={[acrossText.small, styles.slab]}>
            {notice}
          </Text>
        )}
        {room.canWrite && !ended && (
          <ChatComposer
            key={editing?.id ?? 'new'}
            feed={feed}
            limits={limits}
            editing={editing}
            onDone={stopEditing}
          />
        )}
      </Cobbles>
      {reporting && (
        <ReportSheet
          message={reporting}
          familyName={family.name}
          onClose={() => setReporting(undefined)}
        />
      )}
      {photo && (
        <Modal animationType="fade" onRequestClose={() => setPhoto(undefined)}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sluit de foto"
            onPress={() => setPhoto(undefined)}
            style={styles.large}
          >
            <Photo
              media={photo}
              size="display"
              style={{
                ...styles.largePhoto,
                aspectRatio: photo.width && photo.height ? photo.width / photo.height : 1,
              }}
            />
          </Pressable>
        </Modal>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flexible: { flex: 1 },
  waiting: { flex: 1, justifyContent: 'center', gap: 16 },
  centered: { textAlign: 'center' },
  // Upside down: this fills from the top when there is little to show.
  talk: { flexGrow: 1, justifyContent: 'flex-end', paddingVertical: 12 },
  day: { paddingVertical: 10, fontSize: 16, textAlign: 'center' },
  new: {
    overflow: 'hidden',
    alignSelf: 'center',
    marginVertical: 8,
    paddingHorizontal: 18,
    paddingVertical: 6,
    borderRadius: 17,
    backgroundColor: colors.night,
    color: colors.paper,
    fontSize: 15,
  },
  loading: { padding: 16 },
  slab: { padding: 12, borderRadius: 10, overflow: 'hidden', backgroundColor: pavement },
  large: { flex: 1, justifyContent: 'center', backgroundColor: colors.night },
  largePhoto: { width: '100%', maxHeight: '100%' },
});
