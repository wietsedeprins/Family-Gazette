import {
  deliveryModeTexts,
  describeConsent,
  describeDay,
  describeExpiry,
  describeLight,
  describePrint,
  describeProblem,
  describeRoom,
  type FamilyLink,
  familyLinkPageSchema,
  type LinkInvitation,
  linkInvitationPageSchema,
  localeLabels,
  managersOnly,
  type Resident,
  residentSchema,
  sentLinkInvitationSchema,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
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

interface Behind {
  resident: Resident;
  links: FamilyLink[];
  invitations: LinkInvitation[];
}

async function readResident(client: ApiClient, path: string): Promise<ApiResult<Behind>> {
  const [resident, links, invitations] = await Promise.all([
    client.request(path, { schema: residentSchema }),
    client.request(`${path}/family-links?limit=100`, { schema: familyLinkPageSchema }),
    client.request(`${path}/link-invitations?limit=100`, { schema: linkInvitationPageSchema }),
  ]);
  if (!resident.ok) return resident;
  if (!links.ok) return links;
  if (!invitations.ok) return invitations;
  return {
    ok: true,
    data: {
      resident: resident.data,
      links: links.data.items,
      invitations: invitations.data.items,
    },
  };
}

const paint = [colors.lamp, colors.noon, colors.apricot];

export default function ResidentScreen() {
  const { residentId } = useLocalSearchParams<{ residentId: string }>();
  const path = `/residents/${encodeURIComponent(residentId)}`;
  const { client } = useSession();
  const read = useCallback((api: ApiClient) => readResident(api, path), [path]);
  const { data, problem, load } = useLoaded(read);
  const [notice, setNotice] = useState<string>();
  const { width } = useWindowDimensions();
  if (!data) return <HouseWaiting problem={problem} retry={() => void load()} />;

  const { resident, links, invitations } = data;
  const { displayName, organizationId, siteName, room, locale, deliveryMode } = resident;
  const keeps = resident.role === 'site_manager' && resident.status !== 'archived';
  const consent = describeConsent(resident);

  const remove = async (what: string, done: string) => {
    const options = { method: 'DELETE', schema: z.undefined() } as const;
    const result = await client.request(`${path}/${what}`, options);
    setNotice(result.ok ? done : describeProblem(result.status, { 403: managersOnly }));
    await load();
  };
  const resend = async ({ id }: LinkInvitation) => {
    const options = { method: 'POST', schema: sentLinkInvitationSchema } as const;
    const result = await client.request(`${path}/link-invitations/${id}/resend`, options);
    if (!result.ok) setNotice(describeProblem(result.status, { 403: managersOnly }));
    else if (result.data.emailSent) setNotice('De uitnodiging is onderweg.');
    else setNotice('De e-mail vertrok niet. Probeer het straks opnieuw.');
    await load();
  };

  return (
    <HouseScreen
      title={displayName}
      text={[siteName, describeRoom(room)?.toLowerCase()].filter(Boolean).join(', ')}
      front="brick"
      drawing={
        <View style={styles.window}>
          <Pane
            families={resident.linkedFamilyCount}
            waiting={resident.openInvitationCount > 0}
            width={Math.min(width - 48, 360)}
          />
        </View>
      }
    >
      {(problem ?? notice) && (
        <Text accessibilityRole="alert" style={houseText.notice}>
          {problem ?? notice}
        </Text>
      )}
      <Text accessibilityRole="header" style={houseText.heading}>
        {links.length > 0 ? 'Er brandt licht voor' : describeLight(resident)}
      </Text>
      {links.map((link, index) => (
        <View key={link.id} style={[styles.family, { backgroundColor: paint[index % 3] }]}>
          <Text style={houseText.name}>{link.familyName}</Text>
          <Text style={houseText.dark}>
            {link.relationshipLabel}
            {link.consentedAt && `, sinds ${describeDay(link.consentedAt)}`}
          </Text>
          <Text style={houseText.dark}>{describePrint(link.organizationMayPrint)}</Text>
          {keeps && (
            <Action
              label="Koppeling stoppen"
              tone="link"
              onPress={() =>
                confirmStop(
                  'Koppeling stoppen?',
                  `${link.familyName} kan dan meteen niets meer sturen naar ${displayName}.`,
                  'Stop',
                  () => void remove(`family-links/${link.id}`, 'De koppeling is gestopt.'),
                )
              }
            />
          )}
        </View>
      ))}
      {links.length === 0 && (
        <Text style={houseText.dark}>
          Het licht gaat aan zodra een familie zelf ja zegt op jullie uitnodiging.
        </Text>
      )}
      {invitations.map((invitation) => {
        const { id, email, relationshipLabel, status, expiresAt } = invitation;
        const declined = status === 'declined';
        return (
          <View key={id} style={styles.invitation}>
            <Text style={[houseText.dark, houseText.strong]}>{email}</Text>
            <Text style={houseText.dark}>
              {relationshipLabel}.{' '}
              {declined ? 'Wil liever niet meedoen' : describeExpiry(expiresAt)}
            </Text>
            {keeps && (
              <View style={styles.links}>
                {!declined && (
                  <Action
                    label="Opnieuw sturen"
                    tone="link"
                    onPress={() => void resend(invitation)}
                  />
                )}
                <Action
                  label={declined ? 'Opruimen' : 'Intrekken'}
                  tone="link"
                  onPress={() =>
                    void remove(
                      `link-invitations/${id}`,
                      declined ? 'Opgeruimd.' : 'De uitnodiging is ingetrokken.',
                    )
                  }
                />
              </View>
            )}
          </View>
        );
      })}
      <View style={styles.consent}>
        <Text style={[houseText.dark, houseText.strong]}>{consent.who}</Text>
        <Text style={houseText.dark}>{consent.noted}</Text>
        <Text style={houseText.dark}>
          De krant komt in het {localeLabels[locale] ?? locale}, {deliveryModeTexts[deliveryMode]}.
          {resident.status === 'paused' && ' Ze staat nu even stil.'}
        </Text>
      </View>
      {keeps && (
        <>
          <Action
            label="Familie uitnodigen"
            tone="primary"
            onPress={() =>
              router.push({
                pathname: '/organisaties/[organizationId]/familie-uitnodigen',
                params: { organizationId, residentId, name: displayName },
              })
            }
          />
          <Action
            label="Gegevens aanpassen"
            tone="link"
            onPress={() =>
              router.push({
                pathname: '/organisaties/[organizationId]/gegevens',
                params: { organizationId, residentId },
              })
            }
          />
        </>
      )}
    </HouseScreen>
  );
}

const styles = StyleSheet.create({
  window: { alignItems: 'center', marginTop: 20 },
  family: { gap: 2, padding: 16, paddingBottom: 4 },
  invitation: { paddingTop: 12, borderTopWidth: 3, borderTopColor: colors.apricot },
  links: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -20 },
  consent: { paddingLeft: 14, borderLeftWidth: 8, borderLeftColor: colors.door },
});
