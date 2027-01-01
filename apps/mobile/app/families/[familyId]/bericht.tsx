import { describeProblem, messageProblems, messageSchema } from '@fgos/contracts';
import { colors } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { Action } from '../../../components/action';
import { confirmStop } from '../../../components/house-screen';
import {
  LineScreen,
  lineText,
  LineWaiting,
  Peg,
  Photo,
  Rope,
  Signature,
} from '../../../components/line';
import type { ApiClient } from '../../../lib/api-client';
import { useSession } from '../../../lib/session';
import { useLoaded } from '../../../lib/use-loaded';

/** One message, close by. */
export default function MessageScreen() {
  const { familyId, messageId } = useLocalSearchParams<{ familyId: string; messageId: string }>();
  const path = `/messages/${encodeURIComponent(messageId)}`;
  const { client } = useSession();
  const read = useCallback(
    (api: ApiClient) => api.request(path, { schema: messageSchema }),
    [path],
  );
  const { data: message, problem, load } = useLoaded(read);
  const [refusal, setRefusal] = useState<string>();
  if (!message) return <LineWaiting problem={problem} retry={() => void load()} />;

  const { authorName, media, body, status, canEdit, canArchive, canDelete } = message;
  const archived = status === 'archived';

  const move = async () => {
    const result = await client.request(`${path}/${archived ? 'restore' : 'archive'}`, {
      method: 'POST',
      schema: messageSchema,
    });
    if (result.ok) router.back();
    else setRefusal(describeProblem(result.status, messageProblems));
  };
  const remove = async () => {
    const result = await client.request(path, { method: 'DELETE', schema: z.undefined() });
    if (result.ok) router.back();
    else setRefusal(describeProblem(result.status, messageProblems));
  };

  return (
    <LineScreen title={`Van ${authorName}`}>
      <View style={styles.line}>
        <Rope />
        <View style={[styles.cloth, media.length === 0 && styles.textOnly]}>
          <Peg style={{ left: '14%' }} />
          <Peg style={{ right: '14%' }} />
          {media.map((photo, index) => (
            <Photo
              key={photo.id}
              media={photo}
              size="display"
              label={`Foto ${index + 1} van ${media.length}`}
              style={{ width: '100%', aspectRatio: (photo.width ?? 4) / (photo.height ?? 3) }}
            />
          ))}
          {body !== '' && <Text style={lineText.story}>{body}</Text>}
          <Signature message={message} />
        </View>
      </View>
      <View style={styles.after}>
        {(problem ?? refusal) && (
          <Text accessibilityRole="alert" style={lineText.problem}>
            {problem ?? refusal}
          </Text>
        )}
        {archived && (
          <Text style={lineText.body}>Dit bericht is van de lijn gehaald. Het is bewaard.</Text>
        )}
        {canEdit && !archived && (
          <Action
            label="Aanpassen"
            tone="primary"
            onPress={() =>
              router.push({
                pathname: '/families/[familyId]/schrijven',
                params: { familyId, messageId },
              })
            }
          />
        )}
        {canArchive && (
          <Action
            label={archived ? 'Hang het terug' : 'Haal van de lijn'}
            tone="link"
            onPress={() => void move()}
          />
        )}
        {canDelete && (
          <Action
            label="Verwijderen"
            tone="link"
            onPress={() =>
              confirmStop(
                'Dit bericht verwijderen?',
                'Het bericht en de foto’s verdwijnen voor iedereen. Dit kun je niet terugdraaien.',
                'Verwijder',
                () => void remove(),
              )
            }
          />
        )}
      </View>
    </LineScreen>
  );
}

const styles = StyleSheet.create({
  line: { paddingTop: 22 },
  cloth: {
    width: '90%',
    maxWidth: 560,
    alignSelf: 'center',
    gap: 14,
    padding: 14,
    backgroundColor: colors.paper,
  },
  textOnly: { paddingTop: 30 },
  after: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    gap: 8,
    padding: 20,
    paddingBottom: 48,
  },
});
