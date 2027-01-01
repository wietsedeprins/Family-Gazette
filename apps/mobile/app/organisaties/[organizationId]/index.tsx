import {
  describeLight,
  describeRoom,
  describeSiteRole,
  describeStaff,
  type Organization,
  organizationSchema,
  type Resident,
  residentPageSchema,
  type Site,
  sitePageSchema,
  type StaffMember,
  staffMemberPageSchema,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Action } from '../../../components/action';
import { HouseScreen, houseText, HouseWaiting, Pane, Roof } from '../../../components/house-screen';
import type { ApiClient, ApiResult } from '../../../lib/api-client';
import { useLoaded } from '../../../lib/use-loaded';

interface Building {
  organization: Organization;
  sites: Site[];
  site: Site | undefined;
  residents: Resident[];
  more: boolean;
  staff: StaffMember[];
}

async function readBuilding(
  client: ApiClient,
  organizationId: string,
  siteId: string | undefined,
): Promise<ApiResult<Building>> {
  const path = `/organizations/${encodeURIComponent(organizationId)}`;
  const [organization, sites] = await Promise.all([
    client.request(path, { schema: organizationSchema }),
    client.request(`${path}/sites?limit=100`, { schema: sitePageSchema }),
  ]);
  if (!organization.ok) return organization;
  if (!sites.ok) return sites;
  const all = sites.data.items.sort((a, b) => a.name.localeCompare(b.name, 'nl'));
  const site = all.find(({ id }) => id === siteId) ?? all[0];
  const nothing = { ok: true, data: { items: [], nextCursor: null } } as const;
  const { role } = organization.data;
  const [residents, staff] = await Promise.all([
    site
      ? client.request(`${path}/residents?limit=100&siteId=${site.id}`, {
          schema: residentPageSchema,
        })
      : nothing,
    role === 'owner' || role === 'admin'
      ? client.request(`${path}/staff?limit=100`, { schema: staffMemberPageSchema })
      : nothing,
  ]);
  if (!residents.ok) return residents;
  if (!staff.ok) return staff;
  return {
    ok: true,
    data: {
      organization: organization.data,
      sites: all,
      site,
      residents: [...residents.data.items],
      more: residents.data.nextCursor !== null,
      staff: [...staff.data.items],
    },
  };
}

export default function BuildingScreen() {
  const { organizationId } = useLocalSearchParams<{ organizationId: string }>();
  const [siteId, setSiteId] = useState<string>();
  const read = useCallback(
    (client: ApiClient) => readBuilding(client, organizationId, siteId),
    [organizationId, siteId],
  );
  const { data, problem, load } = useLoaded(read);
  const { width } = useWindowDimensions();
  if (!data) return <HouseWaiting problem={problem} retry={() => void load()} />;

  const { organization, sites, site, residents, more, staff } = data;
  const room = (Math.min(width, 560) - 40 - 32 - 18) / 2;
  return (
    <HouseScreen
      title={site ? `Wie woont er in ${site.name}?` : organization.legalName}
      text={
        site
          ? undefined
          : 'Je ziet hier nog geen huis. Een beheerder zet er een neer op de website, of geeft je toegang.'
      }
      front="noon"
      below="night"
      drawing={
        <View style={styles.building}>
          {sites.length > 1 && (
            <View style={styles.sites}>
              {sites.map(({ id, name, address }) => {
                const selected = id === site?.id;
                return (
                  <Pressable
                    key={id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setSiteId(id)}
                    style={[styles.site, selected && styles.siteChosen]}
                  >
                    <Text style={[houseText.dark, houseText.strong, selected && houseText.onDark]}>
                      {name}, {address.city}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          <Roof />
          <View style={styles.walls}>
            {residents.map((resident) => (
              <Room key={resident.id} resident={resident} width={room} />
            ))}
            {residents.length === 0 && (
              <Text style={houseText.light}>Nog niemand heeft hier een raam.</Text>
            )}
            {more && (
              <Text style={houseText.light}>
                Dit zijn de eerste 100 bewoners. De anderen vind je op de website.
              </Text>
            )}
            {site?.role === 'site_manager' && (
              <View style={styles.wide}>
                <Action
                  label="Bewoner toevoegen"
                  tone="lamp"
                  onPress={() =>
                    router.push({
                      pathname: '/organisaties/[organizationId]/gegevens',
                      params: { organizationId, siteId: site.id },
                    })
                  }
                />
              </View>
            )}
          </View>
        </View>
      }
    >
      <Text accessibilityRole="header" style={[houseText.heading, houseText.onDark]}>
        Aan de balie
      </Text>
      {problem && (
        <Text accessibilityRole="alert" style={houseText.notice}>
          {problem}
        </Text>
      )}
      {staff.map((member) => (
        <View key={member.id} accessible>
          <Text style={[houseText.light, houseText.strong]}>{member.displayName}</Text>
          <Text style={houseText.light}>{describeStaff(member)}</Text>
        </View>
      ))}
      <Text style={houseText.light}>
        {staff.length > 0
          ? 'Collega’s uitnodigen, toegang wijzigen en huizen toevoegen kan op de website.'
          : sites.map(({ role, name }) => `${describeSiteRole(role, name)}.`).join('\n')}
      </Text>
    </HouseScreen>
  );
}

function Room({ resident, width }: { resident: Resident; width: number }) {
  const { id, organizationId, displayName, room, linkedFamilyCount, openInvitationCount } =
    resident;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() =>
        router.push({
          pathname: '/organisaties/[organizationId]/bewoner',
          params: { organizationId, residentId: id },
        })
      }
      style={({ pressed }) => ({ width, opacity: pressed ? 0.8 : 1 })}
    >
      <Pane families={linkedFamilyCount} waiting={openInvitationCount > 0} width={width} />
      <Text style={[houseText.name, houseText.onDark, styles.roomName]}>{displayName}</Text>
      {room && <Text style={houseText.light}>{describeRoom(room)}</Text>}
      <Text style={houseText.light}>{describeLight(resident)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  building: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20 },
  sites: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  site: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
    backgroundColor: colors.paper,
  },
  siteChosen: { backgroundColor: colors.night },
  walls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 18,
    rowGap: 26,
    marginTop: -1,
    padding: 16,
    paddingBottom: 24,
    backgroundColor: colors.brick,
  },
  wide: { width: '100%' },
  roomName: { marginTop: 8 },
});
