import {
  changedElsewhere,
  checkResidentChangeForm,
  checkResidentForm,
  consentGiverOptions,
  deliveryModeLabels,
  describeProblem,
  localeLabels,
  managersOnly,
  type Resident,
  residentFormValues,
  residentSchema,
  type Site,
  sitePageSchema,
} from '@fgos/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import {
  confirmStop,
  HouseScreen,
  houseText,
  HouseWaiting,
  Pane,
} from '../../../components/house-screen';
import { PostForm } from '../../../components/post-form';
import type { ApiClient, ApiResult } from '../../../lib/api-client';
import { useSession } from '../../../lib/session';
import { useLoaded } from '../../../lib/use-loaded';

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));
const own = { 403: managersOnly, 409: changedElsewhere };

async function readForm(
  client: ApiClient,
  organizationId: string,
  residentId: string | undefined,
): Promise<ApiResult<{ sites: Site[]; resident: Resident | undefined }>> {
  const path = `/organizations/${encodeURIComponent(organizationId)}/sites?limit=100`;
  const [sites, resident] = await Promise.all([
    client.request(path, { schema: sitePageSchema }),
    residentId
      ? client.request(`/residents/${encodeURIComponent(residentId)}`, { schema: residentSchema })
      : undefined,
  ]);
  if (!sites.ok) return sites;
  if (resident && !resident.ok) return resident;
  const managed = sites.data.items.filter(({ role }) => role === 'site_manager');
  return { ok: true, data: { sites: managed, resident: resident?.data } };
}

/** A new window without `residentId`; otherwise the details of that resident. */
export default function ResidentFormScreen() {
  const { organizationId, residentId, siteId } = useLocalSearchParams<{
    organizationId: string;
    residentId?: string;
    siteId?: string;
  }>();
  const { client } = useSession();
  const read = useCallback(
    (api: ApiClient) => readForm(api, organizationId, residentId),
    [organizationId, residentId],
  );
  const { data, problem, load } = useLoaded(read);
  const [refusal, setRefusal] = useState<string>();
  if (!data) return <HouseWaiting problem={problem} retry={() => void load()} />;
  const { sites, resident } = data;

  const archive = async ({ id }: Resident) => {
    const request = { method: 'DELETE', schema: z.undefined() } as const;
    const result = await client.request(`/residents/${id}`, request);
    if (result.ok) {
      router.dismissTo({
        pathname: '/organisaties/[organizationId]',
        params: { organizationId },
      });
    } else setRefusal(describeProblem(result.status, own));
  };

  return (
    <HouseScreen
      title={resident ? `Het raam van ${resident.displayName}` : 'Wie krijgt er een raam?'}
      text={
        resident
          ? undefined
          : 'Vraag het eerst aan de bewoner zelf. We bewaren alleen wat de krant nodig heeft.'
      }
      front="brick"
      drawing={
        <View style={styles.window}>
          <Pane families={resident?.linkedFamilyCount ?? 0} width={180} />
        </View>
      }
    >
      {refusal && (
        <Text accessibilityRole="alert" style={houseText.notice}>
          {refusal}
        </Text>
      )}
      <PostForm
        submit={resident ? 'Bewaar dit' : 'Zet het raam open'}
        check={(values) => (resident ? checkResidentChangeForm(values) : checkResidentForm(values))}
        initial={{
          siteId: siteId ?? sites[0]?.id ?? '',
          locale: 'nl-BE',
          consentGivenBy: '',
          ...(resident && residentFormValues(resident)),
        }}
        send={async (body) => {
          const result = resident
            ? await client.request(`/residents/${resident.id}`, {
                method: 'PATCH',
                body: { ...body, updatedAt: resident.updatedAt },
                schema: residentSchema,
              })
            : await client.request(
                `/organizations/${encodeURIComponent(organizationId)}/residents`,
                { method: 'POST', body, schema: residentSchema },
              );
          if (!result.ok) return describeProblem(result.status, own);
          if (resident) router.back();
          else {
            router.replace({
              pathname: '/organisaties/[organizationId]/bewoner',
              params: { organizationId, residentId: result.data.id },
            });
          }
          return undefined;
        }}
        fields={[
          { name: 'displayName', label: 'Naam in de krant, zoals Jeanne Peeters' },
          {
            name: 'siteId',
            label: 'Huis',
            options: sites.map(({ id, name }) => ({ value: id, label: name })),
          },
          { name: 'room', label: 'Kamer, als die er is' },
          { name: 'locale', label: 'Taal van de krant', options: options(localeLabels) },
          ...(resident
            ? []
            : [
                {
                  name: 'consentGivenBy',
                  label: 'Wie vroeg om de krant?',
                  options: consentGiverOptions(),
                },
              ]),
        ]}
        choice={{
          name: 'deliveryMode',
          legend: 'Hoe komt de krant?',
          options: options(deliveryModeLabels),
          segmented: true,
        }}
        {...(resident && {
          other: {
            label: 'Woont hier niet meer',
            onPress: () =>
              confirmStop(
                `Het raam van ${resident.displayName} sluiten?`,
                'Alle koppelingen en uitnodigingen stoppen meteen.',
                'Sluit het raam',
                () => void archive(resident),
              ),
          },
        })}
      />
    </HouseScreen>
  );
}

const styles = StyleSheet.create({ window: { alignItems: 'center', marginTop: 20 } });
