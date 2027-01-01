import type { FieldErrors, FormCheck } from '@fgos/contracts';
import { colors, postmarkAspectRatio, postmarkSvg, stampAspectRatio, stampSvg } from '@fgos/design';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { Action } from './action';

type Values = Record<string, string>;

interface Field extends Pick<TextInputProps, 'autoComplete' | 'textContentType' | 'keyboardType'> {
  name: string;
  label: string;
  secret?: boolean;
}

interface Choice {
  name: string;
  legend: string;
  options: { value: string; label: string }[];
}

interface PostcardProps<T> {
  title: string;
  fields: Field[];
  choice?: Choice;
  submit: string;
  check: (values: Values) => FormCheck<T>;
  /** Sends the card; answers with a problem to show, or nothing when it arrived. */
  send: (data: T) => Promise<string | undefined>;
  other: { label: string; onPress: () => void };
}

/** A form as a postcard: title and stamp on top, address lines below. */
export function Postcard<T>(props: PostcardProps<T>) {
  const { title, fields, choice, submit, check, send, other } = props;
  const [values, setValues] = useState<Values>(() =>
    choice ? { [choice.name]: choice.options[0]?.value ?? '' } : {},
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  const change = (name: string, value: string) =>
    setValues((current) => ({ ...current, [name]: value }));

  const post = async () => {
    if (busy) return;
    const empty = Object.fromEntries(fields.map(({ name }) => [name, '']));
    const result = check({ ...empty, ...values });
    setErrors(result.ok ? {} : result.errors);
    setProblem(undefined);
    if (!result.ok) return;
    setBusy(true);
    setProblem(await send(result.data));
    setBusy(false);
  };

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <View accessible={false}>
          <SvgXml xml={stampSvg} width={80} height={80 / stampAspectRatio} />
        </View>
      </View>
      <View accessible={false} style={styles.postmark}>
        <SvgXml xml={postmarkSvg} width={170} height={170 / postmarkAspectRatio} />
      </View>
      {problem && (
        <Text accessibilityRole="alert" style={styles.problem}>
          {problem}
        </Text>
      )}
      {choice && (
        <View accessibilityRole="radiogroup" accessibilityLabel={choice.legend}>
          <Text style={styles.label}>{choice.legend}</Text>
          {choice.options.map(({ value, label }) => {
            const checked = values[choice.name] === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ checked }}
                onPress={() => change(choice.name, value)}
                style={styles.option}
              >
                <View style={styles.ring}>{checked && <View style={styles.dot} />}</View>
                <Text style={styles.text}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {fields.map(({ name, label, secret = false, ...input }) => (
        <View key={name}>
          <Text style={styles.label}>{label}</Text>
          <TextInput
            {...input}
            accessibilityLabel={label}
            accessibilityHint={errors[name]}
            value={values[name] ?? ''}
            onChangeText={(value) => change(name, value)}
            onSubmitEditing={name === fields.at(-1)?.name ? () => void post() : undefined}
            secureTextEntry={secret}
            autoCapitalize={secret || input.keyboardType ? 'none' : 'words'}
            autoCorrect={false}
            style={[styles.input, errors[name] ? styles.inputWrong : undefined]}
          />
          {errors[name] && (
            <Text accessibilityRole="alert" style={styles.error}>
              {errors[name]}
            </Text>
          )}
        </View>
      ))}
      <Action label={submit} tone="primary" busy={busy} onPress={() => void post()} />
      <Action label={other.label} tone="link" onPress={other.onPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16, padding: 22, paddingBottom: 12, backgroundColor: colors.paper },
  top: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  title: {
    flex: 1,
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 38,
    lineHeight: 42,
  },
  postmark: { marginTop: -10 },
  label: { color: colors.night, fontFamily: 'NunitoSans_800ExtraBold', fontSize: 16 },
  text: { flexShrink: 1, color: colors.night, fontFamily: 'NunitoSans_500Medium', fontSize: 18 },
  input: {
    minHeight: 48,
    paddingHorizontal: 2,
    paddingVertical: 8,
    borderBottomWidth: 3,
    borderBottomColor: colors.night,
    color: colors.night,
    fontFamily: 'NunitoSans_500Medium',
    fontSize: 18,
  },
  inputWrong: { borderBottomColor: colors.mailbox },
  error: {
    paddingTop: 6,
    color: colors.mailbox,
    fontFamily: 'NunitoSans_800ExtraBold',
    fontSize: 16,
  },
  problem: {
    padding: 14,
    backgroundColor: colors.mailbox,
    color: colors.paper,
    fontFamily: 'NunitoSans_800ExtraBold',
    fontSize: 16,
  },
  option: { minHeight: 48, flexDirection: 'row', gap: 12, alignItems: 'center' },
  ring: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.night,
  },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.mailbox },
});
