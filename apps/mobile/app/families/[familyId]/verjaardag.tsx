import {
  type Birthday,
  birthdayProblems,
  birthdaySchema,
  birthdayValues,
  birthdayYearHint,
  changedElsewhere,
  checkBirthdayForm,
  dayOf,
  describeBirthday,
  describeProblem,
  fullCalendar,
  monthOptions,
} from '@fgos/contracts';
import { bakeryColors, colors } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { Action } from '../../../components/action';
import { BakeryScreen, bakeryText, Cake } from '../../../components/bakery';
import { confirmStop } from '../../../components/house-screen';
import { PostForm } from '../../../components/post-form';
import type { ApiClient, ApiResult } from '../../../lib/api-client';
import { tuneBells } from '../../../lib/bells';
import { readBirthdays } from '../../../lib/calendar';
import { useSession } from '../../../lib/session';
import { useLoaded } from '../../../lib/use-loaded';

/** One birthday: a new one, or one that is there already. */
export default function BirthdayScreen() {
  const { familyId, birthdayId } = useLocalSearchParams<{
    familyId: string;
    birthdayId?: string;
  }>();
  const read = useCallback(
    async (client: ApiClient): Promise<ApiResult<{ birthday: Birthday | undefined }>> => {
      if (!birthdayId) return { ok: true, data: { birthday: undefined } };
      const all = await readBirthdays(client, familyId);
      if (!all.ok) return all;
      const birthday = all.data.find(({ id }) => id === birthdayId);
      return birthday ? { ok: true, data: { birthday } } : { ok: false, status: 404 };
    },
    [familyId, birthdayId],
  );
  const { data, problem } = useLoaded(read);
  if (!data) {
    return (
      <BakeryScreen title="Een verjaardag">
        {problem ? (
          <Text accessibilityRole="alert" style={bakeryText.problem}>
            {problem}
          </Text>
        ) : (
          <ActivityIndicator color={colors.night} size="large" />
        )}
      </BakeryScreen>
    );
  }
  return <Order familyId={familyId} birthday={data.birthday} />;
}

function Order({ familyId, birthday }: { familyId: string; birthday: Birthday | undefined }) {
  const { client } = useSession();
  const [refusal, setRefusal] = useState<string>();
  const line = birthday && describeBirthday(birthday, dayOf(new Date()));
  const remove = async (id: string) => {
    const path = `/birthdays/${encodeURIComponent(id)}`;
    const result = await client.request(path, { method: 'DELETE', schema: z.undefined() });
    if (result.ok) {
      void tuneBells(client);
      router.back();
    } else setRefusal(describeProblem(result.status, birthdayProblems));
  };
  return (
    <BakeryScreen title={line?.title ?? 'Zet een verjaardag erbij'} text={line?.when}>
      <View style={styles.cake}>
        <Cake age={line?.age ?? null} index={0} size={130} />
      </View>
      {refusal && (
        <Text accessibilityRole="alert" style={bakeryText.problem}>
          {refusal}
        </Text>
      )}
      <View style={styles.order}>
        <PostForm
          check={checkBirthdayForm}
          send={async (data) => {
            const result = birthday
              ? await client.request(`/birthdays/${encodeURIComponent(birthday.id)}`, {
                  method: 'PATCH',
                  body: { ...data, updatedAt: birthday.updatedAt },
                  schema: birthdaySchema,
                })
              : await client.request(`/families/${encodeURIComponent(familyId)}/birthdays`, {
                  method: 'POST',
                  body: data,
                  schema: birthdaySchema,
                });
            if (!result.ok) {
              const conflict = birthday ? changedElsewhere : fullCalendar;
              return describeProblem(result.status, { ...birthdayProblems, 409: conflict });
            }
            void tuneBells(client);
            router.back();
            return undefined;
          }}
          submit={birthday ? 'Bewaar' : 'Bestel een taart'}
          initial={birthday ? birthdayValues(birthday) : { month: '1' }}
          fields={[
            { name: 'name', label: 'Wie is er jarig?' },
            { name: 'day', label: 'Dag', keyboardType: 'number-pad' },
            { name: 'month', label: 'Maand', options: monthOptions },
            { name: 'year', label: birthdayYearHint, keyboardType: 'number-pad' },
          ]}
        />
        {birthday && (
          <Action
            label="Haal deze verjaardag weg"
            tone="link"
            onPress={() =>
              confirmStop(
                'Deze verjaardag weghalen?',
                'Dan komt er geen taart meer in de krant.',
                'Haal weg',
                () => void remove(birthday.id),
              )
            }
          />
        )}
      </View>
    </BakeryScreen>
  );
}

const styles = StyleSheet.create({
  cake: { alignItems: 'center' },
  order: { gap: 8, padding: 18, backgroundColor: bakeryColors.cream },
});
