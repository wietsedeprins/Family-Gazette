import {
  chatBodyMaxLength,
  type ChatFeed,
  type ChatMessage,
  chatMessageSchema,
  chatProblems,
  type ContentLimits,
  describeProblem,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useSession } from '../lib/session';
import { usePhotos } from '../lib/use-photos';
import { acrossText } from './across';
import { lineText } from './line';

/** What someone says, or with `editing` what they make of it. Give it a key per message. */
export function ChatComposer(props: {
  feed: ChatFeed;
  limits: ContentLimits;
  editing: ChatMessage | undefined;
  onDone: () => void;
}) {
  const { feed, limits, editing, onDone } = props;
  const { client } = useSession();
  const [body, setBody] = useState(editing?.body ?? '');
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string>();
  const { photos, room, pick, retry, remove } = usePhotos(
    feed.getState().room.familyId,
    { ...limits, imagesPerMessage: 1 },
    [],
  );
  const photo = photos[0];
  const empty = body.trim() === '' && !photo && !editing?.attachment;
  const held = empty || sending || (photo !== undefined && !photo.media);

  const send = async () => {
    if (held) return;
    setSending(true);
    const result = editing
      ? await client.request(`/chat/messages/${editing.id}`, {
          method: 'PATCH',
          body: { revision: editing.revision, body },
          schema: chatMessageSchema,
        })
      : await feed.send(body.trim(), photo?.media?.id);
    setSending(false);
    setProblem(result.ok ? undefined : describeProblem(result.status, chatProblems));
    if (!result.ok) return;
    if (editing) feed.keep(result.data);
    setBody('');
    if (photo) remove(photo);
    onDone();
  };

  return (
    <>
      {problem && (
        <Text accessibilityRole="alert" style={[lineText.problem, styles.slab]}>
          {problem}
        </Text>
      )}
      {editing && (
        <View style={styles.chosen}>
          <Text style={[acrossText.small, styles.flexible]}>Je past je bericht aan.</Text>
          <Choice label="Toch niet" onPress={onDone} />
        </View>
      )}
      {photo && (
        <View style={styles.chosen}>
          <Image source={photo.uri} contentFit="cover" style={styles.preview} />
          <Text
            accessibilityLiveRegion="polite"
            style={[acrossText.small, styles.flexible, photo.problem && styles.wrong]}
          >
            {photo.problem ??
              (photo.media
                ? 'Klaar om mee te sturen'
                : photo.progress < 1
                  ? `Onderweg, ${Math.round(photo.progress * 100)}%`
                  : 'Bijna klaar')}
          </Text>
          {photo.problem && <Choice label="Opnieuw" onPress={() => retry(photo)} />}
          <Choice label="Haal weg" onPress={() => remove(photo)} />
        </View>
      )}
      <View style={styles.bar}>
        {!editing && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Kies een foto"
            accessibilityState={{ disabled: room === 0 }}
            disabled={room === 0}
            onPress={() => void pick()}
            style={[styles.square, room === 0 && styles.held]}
          >
            <Svg viewBox="0 0 40 32" width={32} height={26}>
              <Path
                d="M4 8h8l4-6h10l4 6h6a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z"
                fill={colors.night}
              />
              <Circle cx={20} cy={18} r={7.5} fill={colors.paper} />
              <Circle cx={20} cy={18} r={4} fill={colors.night} />
            </Svg>
          </Pressable>
        )}
        <TextInput
          accessibilityLabel="Je bericht"
          placeholder="Zeg iets"
          placeholderTextColor={colors.dusk}
          multiline
          autoFocus={editing !== undefined}
          maxLength={chatBodyMaxLength}
          value={body}
          onChangeText={setBody}
          style={[acrossText.body, styles.input]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: held, busy: sending }}
          disabled={held}
          onPress={() => void send()}
          style={[styles.send, held && styles.sendHeld]}
        >
          <Text style={[acrossText.strong, styles.sendLabel]}>{editing ? 'Bewaar' : 'Stuur'}</Text>
        </Pressable>
      </View>
    </>
  );
}

function Choice({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.choice}>
      <Text style={[acrossText.small, acrossText.strong, styles.underlined]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flexible: { flex: 1 },
  slab: { borderRadius: 10 },
  chosen: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    alignItems: 'center',
    padding: 8,
    borderRadius: 10,
    backgroundColor: colors.paper,
  },
  preview: { width: 52, height: 52, backgroundColor: colors.noon },
  wrong: { color: colors.mailbox },
  choice: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  underlined: { textDecorationLine: 'underline' },
  bar: { flexDirection: 'row', gap: 10, alignItems: 'flex-end' },
  square: {
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: colors.paper,
  },
  held: { opacity: 0.6 },
  input: {
    flex: 1,
    minHeight: 54,
    maxHeight: 150,
    paddingHorizontal: 14,
    paddingTop: 13,
    paddingBottom: 13,
    borderRadius: 10,
    backgroundColor: colors.paper,
  },
  send: {
    minHeight: 54,
    justifyContent: 'center',
    paddingHorizontal: 20,
    borderRadius: 10,
    backgroundColor: colors.mailbox,
  },
  sendHeld: { backgroundColor: colors.cobble },
  sendLabel: { color: colors.paper, fontSize: 18 },
});
