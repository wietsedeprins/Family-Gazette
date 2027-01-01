import {
  changedElsewhere,
  checkRecipientForm,
  countryLabels,
  deliveryModeLabels,
  describeProblem,
  localeLabels,
  type Recipient,
  recipientFormValues,
  recipientSchema,
} from '@fgos/contracts';
import { colors, houseIndex } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text } from 'react-native';
import { z } from 'zod';
import { Action } from '../../../components/action';
import { PostForm } from '../../../components/post-form';
import { StreetScreen } from '../../../components/street-screen';
import { useSession } from '../../../lib/session';

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

/** A new house without `recipientId`; otherwise the house of that person. */
export default function AddressScreen() {
  const { familyId, recipientId } = useLocalSearchParams<{
    familyId: string;
    recipientId?: string;
  }>();
  const { client } = useSession();
  const [recipient, setRecipient] = useState<Recipient>();
  const [problem, setProblem] = useState<string>();
  const path = recipientId && `/recipients/${encodeURIComponent(recipientId)}`;

  const load = useCallback(async () => {
    if (!path) return;
    const result = await client.request(path, { schema: recipientSchema });
    if (result.ok) setRecipient(result.data);
    setProblem(result.ok ? undefined : describeProblem(result.status));
  }, [client, path]);
  useEffect(() => void load(), [load]);

  if (path && !recipient) {
    return (
      <StreetScreen title="Adres aanpassen" houses={[undefined]}>
        {problem ? (
          <>
            <Text accessibilityRole="alert" style={styles.text}>
              {problem}
            </Text>
            <Action label="Opnieuw proberen" tone="primary" onPress={() => void load()} />
          </>
        ) : (
          <ActivityIndicator color={colors.night} size="large" />
        )}
      </StreetScreen>
    );
  }

  const stop = () =>
    Alert.alert(
      'Niet meer bezorgen?',
      `${recipient?.displayName} krijgt dan geen nieuwe kranten meer. Wat al verscheen, blijft bewaard.`,
      [
        { text: 'Blijf bezorgen', style: 'cancel' },
        {
          text: 'Stop',
          style: 'destructive',
          onPress: () => {
            if (!path) return;
            void client
              .request(path, { method: 'DELETE', schema: z.undefined() })
              .then((result) => {
                if (result.ok) router.back();
                else setProblem(describeProblem(result.status, { 409: changedElsewhere }));
              });
          },
        },
      ],
    );

  const country = recipient?.address?.countryCode ?? 'BE';
  return (
    <StreetScreen
      title={recipient ? `Het huis van ${recipient.displayName}` : 'Wie krijgt de krant nog?'}
      houses={[recipient && houseIndex(recipient.id)]}
    >
      {problem && (
        <Text accessibilityRole="alert" style={styles.text}>
          {problem}
        </Text>
      )}
      <PostForm
        submit="Bewaar dit adres"
        check={checkRecipientForm}
        initial={{
          countryCode: country,
          locale: 'nl-BE',
          ...(recipient && recipientFormValues(recipient)),
        }}
        send={async (data) => {
          const result = recipient
            ? await client.request(`/recipients/${recipient.id}`, {
                method: 'PATCH',
                body: { ...data, updatedAt: recipient.updatedAt },
                schema: recipientSchema,
              })
            : await client.request(`/families/${encodeURIComponent(familyId)}/recipients`, {
                method: 'POST',
                body: data,
                schema: recipientSchema,
              });
          if (!result.ok) {
            return describeProblem(result.status, { 409: changedElsewhere });
          }
          router.back();
          return undefined;
        }}
        fields={[
          { name: 'displayName', label: 'Naam in de krant, zoals Oma Jeanne' },
          { name: 'postalName', label: 'Naam op de envelop, als die anders is' },
          { name: 'line1', label: 'Straat en nummer' },
          { name: 'line2', label: 'Bus, verdieping of kamer' },
          { name: 'postalCode', label: 'Postcode' },
          { name: 'city', label: 'Gemeente' },
          { name: 'region', label: 'Staat of provincie, als het land die vraagt' },
          {
            name: 'countryCode',
            label: 'Land',
            // The API may hold a country that is not in our list; saving must not change it.
            options: options({ [country]: country, ...countryLabels }),
          },
          { name: 'locale', label: 'Taal van de krant', options: options(localeLabels) },
        ]}
        choice={{
          name: 'deliveryMode',
          legend: 'Hoe komt de krant?',
          options: options(deliveryModeLabels),
          segmented: true,
        }}
        {...(recipient && { other: { label: 'Niet meer bezorgen', onPress: stop } })}
      />
    </StreetScreen>
  );
}

const styles = StyleSheet.create({
  text: { color: colors.night, fontFamily: 'NunitoSans_800ExtraBold', fontSize: 18 },
});
