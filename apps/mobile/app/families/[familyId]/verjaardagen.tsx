import {
  birthdaysText,
  closingMailText,
  closingMailUnconfirmed,
  closingSchema,
  dayOf,
  describeBirthday,
  describeClosing,
  describeProblem,
  mayKeepBirthdays,
  noBirthdays,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Action } from '../../../components/action';
import { BakeryScreen, bakeryText, Cake } from '../../../components/bakery';
import type { ApiClient } from '../../../lib/api-client';
import { readCalendar } from '../../../lib/calendar';
import { useSession } from '../../../lib/session';
import { useLoaded } from '../../../lib/use-loaded';

export default function BirthdaysScreen() {
  const { familyId } = useLocalSearchParams<{ familyId: string }>();
  const { client } = useSession();
  const [refusal, setRefusal] = useState<string>();
  /** What was just chosen, until the answer is there. */
  const [chosen, setChosen] = useState<boolean>();
  const read = useCallback((api: ApiClient) => readCalendar(api, familyId), [familyId]);
  const { data, problem, load } = useLoaded(read);
  const shown = problem ?? refusal;
  const alert = shown && (
    <Text accessibilityRole="alert" style={bakeryText.problem}>
      {shown}
    </Text>
  );
  if (!data) {
    return (
      <BakeryScreen title="Wie is er jarig?">
        {alert}
        {problem ? (
          <Action label="Opnieuw proberen" tone="secondary" onPress={() => void load()} />
        ) : (
          <ActivityIndicator color={colors.night} size="large" />
        )}
      </BakeryScreen>
    );
  }

  const { family, birthdays, closing, user } = data;
  const open = family.status !== 'archived';
  const writes = open && mayKeepBirthdays(family.role);
  const card = open ? describeClosing(closing, family.name) : undefined;
  const mailMe = chosen ?? closing.mailMe;
  const today = dayOf(new Date());
  const order = (birthdayId?: string) =>
    router.push({
      pathname: '/families/[familyId]/verjaardag',
      params: { familyId, ...(birthdayId && { birthdayId }) },
    });
  const setMail = async (value: boolean) => {
    setChosen(value);
    const result = await client.request(`/families/${encodeURIComponent(familyId)}/closing/mail`, {
      method: 'PUT',
      body: { mailMe: value },
      schema: closingSchema,
    });
    setRefusal(result.ok ? undefined : describeProblem(result.status));
    await load();
    setChosen(undefined);
  };

  return (
    <BakeryScreen
      title="Wie is er jarig?"
      text={birthdaysText}
      counter={
        writes && <Action label="Zet een verjaardag erbij" tone="lamp" onPress={() => order()} />
      }
    >
      {alert}
      {card && (
        <View style={styles.closing}>
          <Text accessibilityRole="header" style={bakeryText.heading}>
            {card.title}
          </Text>
          <Text style={bakeryText.body}>{card.text}</Text>
          {writes && (
            <>
              <Action
                label="Schrijf iets"
                tone="primary"
                onPress={() =>
                  router.push({
                    pathname: '/families/[familyId]/schrijven',
                    params: { familyId },
                  })
                }
              />
              <View style={styles.mail}>
                <Text style={[bakeryText.body, styles.flexible]}>{closingMailText}</Text>
                <Switch
                  accessibilityLabel={closingMailText}
                  value={mailMe}
                  onValueChange={(value) => void setMail(value)}
                  trackColor={{ true: colors.door, false: colors.dusk }}
                />
              </View>
              {mailMe && !user.emailConfirmed && (
                <Text style={bakeryText.strong}>{closingMailUnconfirmed}</Text>
              )}
            </>
          )}
        </View>
      )}
      {birthdays.length === 0 && <Text style={bakeryText.body}>{noBirthdays}</Text>}
      {birthdays.map((birthday, index) => {
        const { title, when, age } = describeBirthday(birthday, today);
        return (
          <Pressable
            key={birthday.id}
            accessibilityRole={writes ? 'button' : 'text'}
            accessibilityLabel={`${title}. ${when}`}
            accessibilityHint={writes ? 'Opent de verjaardag om die aan te passen' : undefined}
            disabled={!writes}
            onPress={() => order(birthday.id)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <Cake age={age} index={index} size={72} />
            <View style={styles.flexible}>
              <Text style={bakeryText.heading}>{title}</Text>
              <Text style={bakeryText.body}>{when}</Text>
            </View>
          </Pressable>
        );
      })}
    </BakeryScreen>
  );
}

const styles = StyleSheet.create({
  flexible: { flex: 1 },
  closing: { gap: 12, padding: 18, backgroundColor: colors.paper },
  mail: {
    minHeight: 48,
    flexDirection: 'row',
    gap: 14,
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 2,
    borderTopColor: colors.dawn,
  },
  row: { minHeight: 76, flexDirection: 'row', gap: 14, alignItems: 'center' },
  pressed: { opacity: 0.7 },
});
