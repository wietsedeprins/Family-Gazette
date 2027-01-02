import {
  changedElsewhere,
  describeDay,
  describePrint,
  describeProblem,
  type Family,
  familySchema,
  type LinkedResident,
  linkedResidentSchema,
  localeLabels,
} from '@fgos/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { z } from 'zod';
import { Action } from '../../../components/action';
import {
  confirmStop,
  HouseScreen,
  houseText,
  HouseWaiting,
  Pane,
} from '../../../components/house-screen';
import type { ApiClient, ApiResult } from '../../../lib/api-client';
import { useSession } from '../../../lib/session';
import { useLoaded } from '../../../lib/use-loaded';

async function readLinked(
  client: ApiClient,
  street: string,
  path: string,
): Promise<ApiResult<{ family: Family; resident: LinkedResident }>> {
  const [family, resident] = await Promise.all([
    client.request(street, { schema: familySchema }),
    client.request(path, { schema: linkedResidentSchema }),
  ]);
  if (!family.ok) return family;
  if (!resident.ok) return resident;
  return { ok: true, data: { family: family.data, resident: resident.data } };
}

/** A resident as the linked family sees them, with what the family agreed to. */
export default function LinkedResidentScreen() {
  const { familyId, residentId } = useLocalSearchParams<{
    familyId: string;
    residentId: string;
  }>();
  const street = `/families/${encodeURIComponent(familyId)}`;
  const path = `${street}/residents/${encodeURIComponent(residentId)}`;
  const { client } = useSession();
  const read = useCallback((api: ApiClient) => readLinked(api, street, path), [street, path]);
  const { data, problem, load } = useLoaded(read);
  const [refusal, setRefusal] = useState<string>();
  const { width } = useWindowDimensions();
  if (!data) return <HouseWaiting problem={problem} retry={() => void load()} />;

  const { family, resident } = data;
  const { displayName, siteName, organizationName, organizationMayPrint, updatedAt } = resident;
  const manages = family.role === 'family_admin';
  const makes = (manages || family.role === 'editor') && family.status !== 'archived';

  const changePrinting = async () => {
    const result = await client.request(path, {
      method: 'PATCH',
      body: { organizationMayPrint: !organizationMayPrint, updatedAt },
      schema: linkedResidentSchema,
    });
    setRefusal(result.ok ? undefined : describeProblem(result.status, { 409: changedElsewhere }));
    await load();
  };
  const stop = async () => {
    const result = await client.request(path, { method: 'DELETE', schema: z.undefined() });
    if (result.ok) router.back();
    else setRefusal(describeProblem(result.status));
  };

  return (
    <HouseScreen
      title={displayName}
      text={`${siteName}, ${organizationName}`}
      front="brick"
      drawing={
        <View style={styles.window}>
          <Pane families={1} width={Math.min(width - 48, 360)} />
        </View>
      }
    >
      {(problem ?? refusal) && (
        <Text accessibilityRole="alert" style={houseText.notice}>
          {problem ?? refusal}
        </Text>
      )}
      <Text accessibilityRole="header" style={houseText.heading}>
        Dankzij jullie brandt hier licht
      </Text>
      <Text style={houseText.dark}>
        {family.name} schrijft voor {displayName} sinds {describeDay(resident.linkedAt)}. De krant
        komt in het {localeLabels[resident.locale] ?? resident.locale}.
      </Text>
      {makes && (
        <Action
          label="Krant klaarmaken"
          tone="lamp"
          onPress={() =>
            router.push({
              pathname: '/families/[familyId]/krant',
              params: { familyId, recipientId: residentId },
            })
          }
        />
      )}
      <Action
        label={`Gazetten van ${displayName}`}
        tone="dashed"
        onPress={() =>
          router.push({
            pathname: '/families/[familyId]/kiosk',
            params: { familyId, recipientId: residentId, name: displayName },
          })
        }
      />
      <Text accessibilityRole="header" style={houseText.heading}>
        {describePrint(organizationMayPrint)}
      </Text>
      <Text style={houseText.dark}>
        {organizationMayPrint
          ? `${organizationName} mag jullie krant afdrukken en aan ${displayName} geven.`
          : `${organizationName} mag jullie krant nu niet zelf afdrukken.`}
      </Text>
      {manages && (
        <>
          <Action
            label={organizationMayPrint ? 'Trek dit in' : 'Sta afdrukken toe'}
            tone="dashed"
            onPress={() => void changePrinting()}
          />
          <Action
            label={`Stop met schrijven voor ${displayName}`}
            tone="link"
            onPress={() =>
              confirmStop(
                'Het licht uitdoen?',
                'De koppeling stopt meteen. Jullie eigen verhalen en foto’s blijven van jullie.',
                'Stop',
                () => void stop(),
              )
            }
          />
        </>
      )}
    </HouseScreen>
  );
}

const styles = StyleSheet.create({ window: { alignItems: 'center', marginTop: 20 } });
