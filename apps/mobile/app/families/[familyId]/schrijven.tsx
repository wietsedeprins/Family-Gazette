import {
  type ContentLimits,
  contentLimitsSchema,
  createMessageRequestSchema,
  describeProblem,
  emptyMessage,
  type Message,
  messageProblems,
  messageSchema,
  messageTypeOptions,
  movedText,
  photosBroken,
  photosBusy,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { z } from 'zod';
import { Action } from '../../../components/action';
import { Darkroom } from '../../../components/darkroom';
import { confirmStop } from '../../../components/house-screen';
import { LineScreen, lineText, LineWaiting, Peg, Rope } from '../../../components/line';
import { pavement } from '../../../components/street-screen';
import type { ApiClient, ApiResult } from '../../../lib/api-client';
import { tuneBells } from '../../../lib/bells';
import { useSession } from '../../../lib/session';
import { useLoaded } from '../../../lib/use-loaded';
import { type Photo, usePhotos } from '../../../lib/use-photos';

interface Start {
  limits: ContentLimits;
  message: Message | undefined;
}

/** A new message, or one that is there already. */
export default function WriteScreen() {
  const { familyId, messageId } = useLocalSearchParams<{ familyId: string; messageId?: string }>();
  const read = useCallback(
    async (client: ApiClient): Promise<ApiResult<Start>> => {
      const [limits, message] = await Promise.all([
        client.request(`/families/${encodeURIComponent(familyId)}/content-limits`, {
          schema: contentLimitsSchema,
        }),
        messageId
          ? client.request(`/messages/${encodeURIComponent(messageId)}`, { schema: messageSchema })
          : undefined,
      ]);
      if (!limits.ok) return limits;
      if (message && !message.ok) return message;
      return { ok: true, data: { limits: limits.data, message: message?.data } };
    },
    [familyId, messageId],
  );
  const { data, problem, load } = useLoaded(read);
  if (!data) return <LineWaiting problem={problem} retry={() => void load()} />;
  // What is being written stays, also when the phone comes back from the photo library.
  return <Composer familyId={familyId} limits={data.limits} message={data.message} />;
}

function Composer({ familyId, limits, message }: Start & { familyId: string }) {
  const { client } = useSession();
  const [saved, setSaved] = useState(message);
  const [body, setBody] = useState(message?.body ?? '');
  const [type, setType] = useState(message?.messageType ?? 'family_update');
  const [problem, setProblem] = useState<string>();
  const [sending, setSending] = useState<'line' | 'basket'>();
  const [inDarkroom, setInDarkroom] = useState<Photo>();
  const [developed, setDeveloped] = useState(false);
  const { photos, room, pick, retry, remove, replace, move, broken, busy } = usePhotos(
    familyId,
    limits,
    message?.media ?? [],
  );
  const onLine = saved !== undefined && saved.status !== 'draft';
  const hold = broken ? photosBroken : busy ? photosBusy : undefined;

  /** Saves, and hangs it up if asked. Answers with what went wrong. */
  const save = async (to: 'line' | 'basket'): Promise<string | undefined> => {
    const content = {
      body,
      messageType: type,
      mediaIds: photos.flatMap(({ media }) => (media ? [media.id] : [])),
    };
    const check = createMessageRequestSchema.safeParse(content);
    if (!check.success) {
      const empty = body.trim() === '' && content.mediaIds.length === 0;
      return empty ? emptyMessage : messageProblems[400];
    }
    const result = saved
      ? await client.request(`/messages/${saved.id}`, {
          method: 'PATCH',
          body: { ...content, updatedAt: saved.updatedAt },
          schema: messageSchema,
        })
      : await client.request(`/families/${encodeURIComponent(familyId)}/messages`, {
          method: 'POST',
          body: content,
          schema: messageSchema,
        });
    if (!result.ok) return describeProblem(result.status, messageProblems);
    // A second attempt goes on with this draft instead of making another one.
    setSaved(result.data);
    if (to === 'line' && result.data.status === 'draft') {
      const submitted = await client.request(`/messages/${result.data.id}/submit`, {
        method: 'POST',
        schema: messageSchema,
      });
      if (!submitted.ok) return describeProblem(submitted.status, messageProblems);
      // Nobody has to remind somebody who just wrote.
      void tuneBells(client);
    }
    router.back();
    return undefined;
  };
  const send = async (to: 'line' | 'basket') => {
    if (sending) return;
    if (hold) return setProblem(hold);
    setSending(to);
    setProblem(await save(to));
    setSending(undefined);
  };
  const discard = async () => {
    if (!saved) return;
    const path = `/messages/${saved.id}`;
    const result = await client.request(path, { method: 'DELETE', schema: z.undefined() });
    if (result.ok) router.back();
    else setProblem(describeProblem(result.status, messageProblems));
  };

  return (
    <LineScreen
      title={onLine ? 'Je bericht aanpassen' : saved ? 'Verder met je klad' : 'Wat hang je op?'}
      ground="paper"
    >
      <View style={styles.sky}>
        <Rope height={30} />
        <View style={styles.prints}>
          {photos.map((photo, index) => (
            <Print
              key={photo.key}
              photo={photo}
              index={index}
              remove={() => remove(photo)}
              retry={() => retry(photo)}
              edit={() => setInDarkroom(photo)}
              isLast={index === photos.length - 1}
              move={(by) => {
                move(photo, by);
                AccessibilityInfo.announceForAccessibility(
                  movedText(index + 1 + by, photos.length),
                );
              }}
            />
          ))}
        </View>
        <View style={styles.adding}>
          {room > 0 && (
            <Action
              label={photos.length > 0 ? 'Foto erbij' : 'Kies foto’s'}
              tone="secondary"
              onPress={() => void pick()}
            />
          )}
          <Text style={lineText.body}>
            {photos.length} van {limits.imagesPerMessage} foto’s
          </Text>
          {developed && (
            <Text accessibilityLiveRegion="polite" style={lineText.strong}>
              {onLine
                ? 'Je bewerkte foto hangt klaar. Bewaar je bericht nog.'
                : 'Je bewerkte foto hangt klaar.'}
            </Text>
          )}
        </View>
      </View>
      <View style={styles.note}>
        {problem && (
          <Text accessibilityRole="alert" style={lineText.problem}>
            {problem}
          </Text>
        )}
        <View style={styles.field}>
          <Text style={lineText.strong}>Je bericht</Text>
          <TextInput
            accessibilityLabel="Je bericht"
            multiline
            maxLength={5000}
            value={body}
            onChangeText={setBody}
            textAlignVertical="top"
            style={[lineText.body, styles.input]}
          />
        </View>
        <View
          style={styles.field}
          accessibilityRole="radiogroup"
          accessibilityLabel="Wat voor bericht is het?"
        >
          <Text style={lineText.strong}>Wat voor bericht is het?</Text>
          <View style={styles.types}>
            {messageTypeOptions.map(({ value, label }) => {
              const checked = value === type;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked }}
                  onPress={() => setType(value)}
                  style={[styles.type, checked && styles.chosen]}
                >
                  <Text style={[lineText.strong, checked && styles.light]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        {hold && (
          <Text accessibilityLiveRegion="polite" style={lineText.body}>
            {hold}
          </Text>
        )}
        <Action
          label={onLine ? 'Bewaar dit bericht' : 'Hang het aan de lijn'}
          tone="primary"
          busy={sending === 'line'}
          onPress={() => void send('line')}
        />
        {!onLine && (
          <Action
            label="Bewaar als klad"
            tone="link"
            busy={sending === 'basket'}
            onPress={() => void send('basket')}
          />
        )}
        {saved?.status === 'draft' && (
          <Action
            label="Gooi dit klad weg"
            tone="link"
            onPress={() =>
              confirmStop(
                'Dit klad weggooien?',
                'De tekst en de foto’s zijn dan weg.',
                'Gooi weg',
                () => void discard(),
              )
            }
          />
        )}
      </View>
      {inDarkroom?.media && (
        <Darkroom
          media={inDarkroom.media}
          close={() => setInDarkroom(undefined)}
          done={(media) => {
            replace(inDarkroom, media);
            setDeveloped(true);
            setInDarkroom(undefined);
          }}
        />
      )}
    </LineScreen>
  );
}

function Print(props: {
  photo: Photo;
  index: number;
  remove: () => void;
  retry: () => void;
  edit: () => void;
  isLast: boolean;
  move: (by: -1 | 1) => void;
}) {
  const { photo, index, remove, retry, edit, isLast, move } = props;
  const { media, uri, progress, problem } = photo;
  const source = uri ?? media?.thumbnailUrl;
  return (
    <View style={[styles.print, { transform: [{ rotate: index % 2 ? '1.4deg' : '-1.6deg' }] }]}>
      <Peg style={{ left: '50%', marginLeft: -2 }} />
      <View style={styles.picture}>
        {source && <Image source={{ uri: source }} contentFit="cover" style={styles.fill} />}
        {!media && !problem && (
          <View style={styles.progress}>
            <Text style={[lineText.strong, styles.light]}>
              {progress < 1 ? `Bezig, ${Math.round(progress * 100)}%` : 'Bijna klaar'}
            </Text>
            <View style={styles.track}>
              <View style={[styles.done, { width: `${progress * 100}%` }]} />
            </View>
          </View>
        )}
      </View>
      {problem && (
        <>
          <Text accessibilityRole="alert" style={[lineText.strong, styles.wrong]}>
            {problem}
          </Text>
          {uri && (
            <Pressable accessibilityRole="button" onPress={retry} style={styles.retry}>
              <Text style={[lineText.strong, styles.underlined]}>Opnieuw</Text>
            </Pressable>
          )}
        </>
      )}
      {media && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Bewerk foto ${index + 1}`}
          onPress={edit}
          style={styles.edit}
        >
          <Text style={[lineText.strong, styles.underlined]}>Bewerk</Text>
        </Pressable>
      )}
      {!(index === 0 && isLast) && (
        <View style={styles.moves}>
          {([-1, 1] as const).map((by) =>
            (by < 0 ? index > 0 : !isLast) ? (
              <Pressable
                key={by}
                accessibilityRole="button"
                accessibilityLabel={`Hang foto ${index + 1} een plaats ${by < 0 ? 'vroeger' : 'later'}`}
                onPress={() => move(by)}
                style={styles.move}
              >
                <Svg viewBox="0 0 24 24" width={22} height={22}>
                  <Path
                    d={by < 0 ? 'M15 4L7 12l8 8' : 'M9 4l8 8-8 8'}
                    fill="none"
                    stroke={colors.night}
                    strokeWidth={4}
                  />
                </Svg>
              </Pressable>
            ) : (
              <View key={by} style={styles.move} />
            ),
          )}
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Haal foto ${index + 1} weg`}
        onPress={remove}
        style={styles.remove}
      >
        <Svg viewBox="0 0 32 32" width={32} height={32}>
          <Circle cx={16} cy={16} r={16} fill={colors.paper} />
          <Circle cx={16} cy={16} r={13} fill={colors.night} />
          <Path d="M11 11l10 10M21 11L11 21" stroke={colors.paper} strokeWidth={3.5} />
        </Svg>
      </Pressable>
    </View>
  );
}

const column = { width: '100%', maxWidth: 600, alignSelf: 'center' } as const;

const styles = StyleSheet.create({
  sky: { paddingTop: 20, backgroundColor: colors.noon },
  prints: {
    ...column,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    rowGap: 28,
    paddingHorizontal: 20,
  },
  print: {
    width: '30%',
    padding: 7,
    paddingBottom: 16,
    backgroundColor: colors.paper,
    transformOrigin: 'top',
  },
  picture: { aspectRatio: 3 / 4, overflow: 'hidden', backgroundColor: colors.noon },
  fill: { width: '100%', height: '100%' },
  progress: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    left: 0,
    padding: 7,
    backgroundColor: colors.night,
  },
  track: { height: 6, marginTop: 5, backgroundColor: colors.paper },
  done: { height: 6, backgroundColor: colors.lamp },
  wrong: { paddingTop: 8, color: colors.mailbox },
  retry: { minHeight: 44, justifyContent: 'center' },
  edit: { minHeight: 44, marginBottom: -12, alignItems: 'center', justifyContent: 'center' },
  moves: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: -12 },
  move: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  underlined: { textDecorationLine: 'underline' },
  remove: {
    position: 'absolute',
    zIndex: 2,
    top: -12,
    right: -12,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adding: {
    ...column,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 20,
  },
  note: { ...column, gap: 18, padding: 20, paddingBottom: 48, backgroundColor: pavement },
  field: { gap: 8 },
  input: { minHeight: 150, padding: 14, backgroundColor: colors.paper },
  types: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  type: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.paper,
  },
  chosen: { backgroundColor: colors.night },
  light: { color: colors.paper },
});
