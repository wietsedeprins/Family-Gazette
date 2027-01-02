import {
  deliveryModeTexts,
  describeExpiry,
  describeProblem,
  type FamilyInvitation,
  familyRoleDescriptions,
  type LinkedResident,
  localeLabels,
  maxUnreadCount,
  ownFamilyRoleDescriptions,
  type Recipient,
  sentFamilyInvitationSchema,
} from '@fgos/contracts';
import { colors, houseAspectRatio, houseIndex } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { z } from 'zod';
import { Action } from '../../../components/action';
import { Pane } from '../../../components/house-screen';
import { House, pavement, StreetScreen } from '../../../components/street-screen';
import { useSession } from '../../../lib/session';
import { useFamily } from '../../../lib/use-family';

export default function StreetOfFamily() {
  const { familyId } = useLocalSearchParams<{ familyId: string }>();
  const { client } = useSession();
  const { street, problem, load } = useFamily(familyId);
  const [notice, setNotice] = useState<string>();

  if (!street) {
    return (
      <StreetScreen title="De straat" houses={[0, 1, 2]}>
        {problem ? (
          <>
            <Text accessibilityRole="alert" style={styles.dark}>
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

  const { family, members, recipients, linked, invitations, unread } = street;
  const open = family.status !== 'archived';
  const manages = family.role === 'family_admin' && open;
  const seesAddresses = family.role === 'family_admin' || family.role === 'editor';
  const invitationPath = ({ id }: FamilyInvitation) => `/families/${family.id}/invitations/${id}`;

  const resend = async (invitation: FamilyInvitation) => {
    const result = await client.request(`${invitationPath(invitation)}/resend`, {
      method: 'POST',
      schema: sentFamilyInvitationSchema,
    });
    if (!result.ok) setNotice(describeProblem(result.status));
    else if (result.data.emailSent) setNotice('De uitnodiging is onderweg.');
    else setNotice('De e-mail vertrok niet. Probeer het straks opnieuw.');
    await load();
  };
  const revoke = (invitation: FamilyInvitation) =>
    Alert.alert('Uitnodiging intrekken?', `De link voor ${invitation.email} werkt dan niet meer.`, [
      { text: 'Laat staan', style: 'cancel' },
      {
        text: 'Trek in',
        style: 'destructive',
        onPress: () => {
          const options = { method: 'DELETE', schema: z.undefined() } as const;
          void client.request(invitationPath(invitation), options).then((result) => {
            setNotice(
              result.ok ? 'De uitnodiging is ingetrokken.' : describeProblem(result.status),
            );
            return load();
          });
        },
      },
    ]);

  return (
    <StreetScreen
      title={`De straat van ${family.name}`}
      text={
        seesAddresses
          ? recipients.length + linked.length > 0
            ? 'Bij elk huis valt jullie krant in de bus.'
            : 'Hier staat nog geen huis. Wie mag de eerste krant krijgen?'
          : `${ownFamilyRoleDescriptions[family.role]}. Aan de waslijn hangen jullie berichten en foto’s.`
      }
      below="night"
      houses={seesAddresses ? [] : [0, 1, 2]}
      action={
        <View style={styles.doors}>
          <Action
            label="Kijk wat er aan de waslijn hangt"
            tone="primary"
            onPress={() =>
              router.push({
                pathname: '/families/[familyId]/waslijn',
                params: { familyId: family.id },
              })
            }
          />
          <Action
            label={
              unread > 0
                ? `Praat over de straat (${unread >= maxUnreadCount ? '99+' : unread} nieuw)`
                : 'Praat over de straat'
            }
            tone="secondary"
            onPress={() =>
              router.push({
                pathname: '/families/[familyId]/over-de-straat',
                params: { familyId: family.id },
              })
            }
          />
          <Action
            label="Wie is er jarig?"
            tone="secondary"
            onPress={() =>
              router.push({
                pathname: '/families/[familyId]/verjaardagen',
                params: { familyId: family.id },
              })
            }
          />
          <Action
            label="Naar de kiosk"
            tone="lamp"
            onPress={() =>
              router.push({
                pathname: '/families/[familyId]/kiosk',
                params: { familyId: family.id },
              })
            }
          />
        </View>
      }
      street={
        seesAddresses && (
          <View style={styles.houses}>
            {recipients.map((recipient) => (
              <Plate key={recipient.id} recipient={recipient} manages={manages} open={open} />
            ))}
            {linked.map((resident) => (
              <LinkedPlate key={resident.id} familyId={family.id} resident={resident} open={open} />
            ))}
            {manages && <NewPlate familyId={family.id} />}
          </View>
        )
      }
    >
      <Text accessibilityRole="header" style={styles.heading}>
        Op de redactie
      </Text>
      {(problem ?? notice) && (
        <Text accessibilityRole="alert" style={styles.notice}>
          {problem ?? notice}
        </Text>
      )}
      {family.status !== 'active' && (
        <Text style={styles.notice}>
          {open ? 'De krant staat even stil.' : 'Deze familie is opgeheven. Alles is bewaard.'}
        </Text>
      )}
      {members.map(({ id, displayName, role }) => (
        <View key={id} accessible style={styles.member}>
          <View style={styles.portrait}>
            <Text style={styles.initial}>{[...displayName][0]?.toUpperCase()}</Text>
          </View>
          <View style={styles.flexible}>
            <Text style={styles.name}>{displayName}</Text>
            <Text style={styles.light}>{familyRoleDescriptions[role]}</Text>
          </View>
        </View>
      ))}
      {invitations.map((invitation) => (
        <View key={invitation.id} style={styles.invitation}>
          <Text style={styles.name}>{invitation.email}</Text>
          <Text style={styles.light}>{describeExpiry(invitation.expiresAt)}</Text>
          <View style={styles.links}>
            {open && (
              <Action
                label="Opnieuw sturen"
                tone="linkOnDark"
                onPress={() => void resend(invitation)}
              />
            )}
            <Action label="Intrekken" tone="linkOnDark" onPress={() => revoke(invitation)} />
          </View>
        </View>
      ))}
      <Action
        label="Jullie abonnement"
        tone="lamp"
        onPress={() =>
          router.push({
            pathname: '/families/[familyId]/abonnement',
            params: { familyId: family.id },
          })
        }
      />
      {manages && (
        <>
          <Action
            label="Iemand uitnodigen"
            tone="primary"
            onPress={() =>
              router.push({
                pathname: '/families/[familyId]/uitnodigen',
                params: { familyId: family.id },
              })
            }
          />
          <Text style={styles.light}>
            Rollen wijzigen en de familie hernoemen of opheffen kan op de website.
          </Text>
        </>
      )}
    </StreetScreen>
  );
}

/** Two houses beside each other on a phone. */
function useHouseWidth() {
  const { width } = useWindowDimensions();
  return (Math.min(width, 560) - 40 - 12) / 2;
}

function Plate({
  recipient,
  manages,
  open,
}: {
  recipient: Recipient;
  manages: boolean;
  open: boolean;
}) {
  const width = useHouseWidth();
  const { id, familyId, displayName, address, locale, deliveryMode } = recipient;
  return (
    <View style={[styles.lot, { width }]}>
      <Pressable
        accessibilityRole={manages ? 'button' : 'text'}
        accessibilityHint={manages ? 'Opent het adres om het aan te passen' : undefined}
        disabled={!manages}
        onPress={() =>
          router.push({
            pathname: '/families/[familyId]/adres',
            params: { familyId, recipientId: id },
          })
        }
        style={styles.home}
      >
        <House index={houseIndex(id)} width={width * 0.78} />
        <View style={styles.plate}>
          <Text style={styles.plateName}>{displayName}</Text>
          {address && (
            <Text style={styles.plateText}>
              {`${address.line1} ${address.line2}`.trim()}
              {'\n'}
              {address.postalCode} {address.city}
            </Text>
          )}
          <Text style={styles.plateText}>
            {localeLabels[locale] ?? locale}, {deliveryModeTexts[deliveryMode]}
          </Text>
          {manages && <Text style={styles.plateLink}>Aanpassen</Text>}
        </View>
      </Pressable>
      <Gazettes familyId={familyId} id={id} name={displayName} open={open} />
    </View>
  );
}

/** What was made for this house, and the next one. */
function Gazettes(props: { familyId: string; id: string; name: string; open: boolean }) {
  const { familyId, id, name, open } = props;
  return (
    <View style={styles.gazettes}>
      {open && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Krant klaarmaken: ${name}`}
          onPress={() =>
            router.push({
              pathname: '/families/[familyId]/krant',
              params: { familyId, recipientId: id },
            })
          }
          style={styles.gazette}
        >
          <Text style={styles.plateLink}>Krant klaarmaken</Text>
        </Pressable>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Gazetten: ${name}`}
        onPress={() =>
          router.push({
            pathname: '/families/[familyId]/kiosk',
            params: { familyId, recipientId: id, name },
          })
        }
        style={styles.gazette}
      >
        <Text style={styles.plateLink}>Gazetten</Text>
      </Pressable>
    </View>
  );
}

/** Someone who lives in a care home: a lit window in its wall instead of a house. */
function LinkedPlate(props: { familyId: string; resident: LinkedResident; open: boolean }) {
  const { familyId, resident, open } = props;
  const width = useHouseWidth();
  const wall = { width: width * 0.78, height: (width * 0.78) / houseAspectRatio };
  return (
    <View style={[styles.lot, { width }]}>
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          router.push({
            pathname: '/families/[familyId]/bewoner',
            params: { familyId, residentId: resident.id },
          })
        }
        style={styles.home}
      >
        <View style={[styles.wall, wall]}>
          <Pane families={1} width={width * 0.58} />
        </View>
        <View style={styles.plate}>
          <Text style={styles.plateName}>{resident.displayName}</Text>
          <Text style={styles.plateText}>
            Woont in {resident.siteName}
            {'\n'}
            {resident.organizationName}
          </Text>
          <Text style={styles.plateLink}>Bekijk het raam</Text>
        </View>
      </Pressable>
      <Gazettes familyId={familyId} id={resident.id} name={resident.displayName} open={open} />
    </View>
  );
}

function NewPlate({ familyId }: { familyId: string }) {
  const width = useHouseWidth();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/families/[familyId]/adres', params: { familyId } })}
      style={[styles.lot, { width }]}
    >
      <House width={width * 0.78} />
      <View style={[styles.plate, styles.newPlate]}>
        <Text style={[styles.plateName, styles.onRed]}>Nieuw adres</Text>
        <Text style={[styles.plateText, styles.onRed]}>Wie krijgt de krant nog?</Text>
      </View>
    </Pressable>
  );
}

const light = { color: colors.paper, fontFamily: 'NunitoSans_500Medium', fontSize: 16 } as const;

const styles = StyleSheet.create({
  dark: { color: colors.night, fontFamily: 'NunitoSans_500Medium', fontSize: 18 },
  light,
  flexible: { flex: 1 },
  doors: { gap: 12 },
  houses: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 24, paddingBottom: 20 },
  lot: { alignItems: 'center' },
  home: { width: '100%', flexGrow: 1, alignItems: 'center' },
  gazettes: { width: '100%', backgroundColor: colors.lamp },
  gazette: {
    minHeight: 46,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  wall: {
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: 10,
    borderTopColor: pavement,
    backgroundColor: colors.brick,
  },
  plate: {
    width: '100%',
    flexGrow: 1,
    gap: 3,
    padding: 12,
    borderTopWidth: 7,
    borderTopColor: pavement,
    backgroundColor: colors.paper,
  },
  plateName: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 21,
    lineHeight: 25,
  },
  plateText: {
    color: colors.night,
    fontFamily: 'NunitoSans_500Medium',
    fontSize: 15,
    lineHeight: 21,
  },
  plateLink: {
    paddingVertical: 4,
    color: colors.night,
    fontFamily: 'NunitoSans_800ExtraBold',
    fontSize: 15,
    textDecorationLine: 'underline',
  },
  newPlate: { backgroundColor: colors.mailbox },
  onRed: { color: colors.paper },
  heading: { color: colors.paper, fontFamily: 'Caprasimo_400Regular', fontSize: 28 },
  notice: {
    ...light,
    padding: 12,
    backgroundColor: colors.door,
    fontFamily: 'NunitoSans_800ExtraBold',
  },
  member: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  portrait: {
    width: 60,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 30,
    borderWidth: 5,
    borderColor: pavement,
    backgroundColor: colors.lamp,
  },
  initial: { color: colors.night, fontFamily: 'Caprasimo_400Regular', fontSize: 23 },
  name: { color: colors.paper, fontFamily: 'NunitoSans_800ExtraBold', fontSize: 18 },
  invitation: {
    paddingTop: 14,
    borderTopWidth: 2,
    borderTopColor: colors.dusk,
  },
  links: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -20 },
});
