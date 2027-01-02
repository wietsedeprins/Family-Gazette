import {
  describeProblem,
  type Family,
  familyPageSchema,
  type FormCheck,
  fullDay,
  giftCodeProblems,
  type GiftPreview,
  giftPreviewSchema,
  monthsText,
  planPerks,
  redeemProblems,
  subscriptionOverviewSchema,
} from '@fgos/contracts';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { Action } from '../../components/action';
import { gardenText, PacketScreen } from '../../components/garden';
import { PostForm } from '../../components/post-form';
import { readGiftText } from '../../lib/garden';
import { useSession } from '../../lib/session';

function check({ code = '' }: Record<string, string>): FormCheck<string> {
  const read = readGiftText(code);
  return read
    ? { ok: true, data: read }
    : { ok: false, errors: { code: giftCodeProblems[400] ?? '' } };
}

/** A present: first the code, then what is in it and for which family it is. */
export default function GiftScreen() {
  const { client } = useSession();
  const [code, setCode] = useState('');
  const [gift, setGift] = useState<GiftPreview>();
  if (!gift) {
    return (
      <PacketScreen
        title="Je kreeg een zakje nieuws"
        text="Vul de code in van de bon of de e-mail."
        label="wat zou erin zitten?"
      >
        <PostForm
          submit="Kijk wat erin zit"
          check={check}
          send={async (read) => {
            const result = await client.request('/gifts/preview', {
              method: 'POST',
              body: { code: read },
              schema: giftPreviewSchema,
            });
            if (!result.ok) return describeProblem(result.status, giftCodeProblems);
            setCode(read);
            setGift(result.data);
            return undefined;
          }}
          fields={[{ name: 'code', label: 'De code op het zakje' }]}
        />
      </PacketScreen>
    );
  }
  return (
    <PacketScreen
      title={`Een zakje van ${gift.senderName}`}
      text={`Voor ${gift.recipientName}: ${monthsText(gift.months)} ${gift.planName}.`}
      label={`${monthsText(gift.months)} bloei`}
    >
      {gift.message !== '' && (
        <View>
          <Text style={gardenText.letter}>{gift.message}</Text>
          <Text style={gardenText.darkStrong}>{gift.senderName}</Text>
        </View>
      )}
      <View>
        {planPerks(gift.entitlements).map((perk) => (
          <Text key={perk} style={gardenText.dark}>
            {perk}
          </Text>
        ))}
      </View>
      <Unpack code={code} />
      <Text style={gardenText.dark}>
        Uitpakken kan tot {fullDay(gift.expiresAt)}. Dan begint het te bloeien.
      </Text>
    </PacketScreen>
  );
}

/** For a family that this person manages. Without one they first hang a letterbox. */
function Unpack({ code }: { code: string }) {
  const { client } = useSession();
  const [families, setFamilies] = useState<Family[]>();
  const [problem, setProblem] = useState<string>();
  const load = useCallback(async () => {
    const result = await client.request('/families?limit=100', { schema: familyPageSchema });
    setProblem(result.ok ? undefined : describeProblem(result.status));
    if (result.ok) setFamilies(result.data.items.filter(({ role }) => role === 'family_admin'));
  }, [client]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  if (problem) {
    return (
      <>
        <Text accessibilityRole="alert" style={gardenText.problem}>
          {problem}
        </Text>
        <Action label="Opnieuw proberen" tone="night" onPress={() => void load()} />
      </>
    );
  }
  const [first] = families ?? [];
  if (!families) return null;
  if (!first) {
    return (
      <>
        <Text style={gardenText.dark}>
          Het zakje hoort bij een familie die jij beheert. Hang eerst een brievenbus op.
        </Text>
        <Action
          label="Hang een bus op"
          tone="primary"
          onPress={() => router.push({ pathname: '/families/nieuw', params: { terug: '1' } })}
        />
      </>
    );
  }
  return (
    <PostForm
      // Another list is another form, with a family of that list filled in.
      key={families.map(({ id }) => id).join()}
      submit="Pak het cadeau uit"
      initial={{ familyId: first.id }}
      check={({ familyId = first.id }) => ({ ok: true, data: familyId })}
      send={async (familyId) => {
        const result = await client.request('/gifts/redeem', {
          method: 'POST',
          body: { code, familyId },
          schema: subscriptionOverviewSchema,
        });
        if (!result.ok) return describeProblem(result.status, redeemProblems);
        router.replace({ pathname: '/families/[familyId]/abonnement', params: { familyId } });
        return undefined;
      }}
      fields={[
        {
          name: 'familyId',
          label: 'Voor welke straat?',
          options: families.map(({ id, name }) => ({ value: id, label: name })),
        },
      ]}
    />
  );
}
