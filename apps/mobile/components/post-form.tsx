import type { FieldErrors, FormCheck } from '@fgos/contracts';
import { colors } from '@fgos/design';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import { Action } from './action';

type Values = Record<string, string>;

interface Option {
  value: string;
  label: string;
}

interface Field extends Pick<TextInputProps, 'autoComplete' | 'textContentType' | 'keyboardType'> {
  name: string;
  label: string;
  secret?: boolean;
  /** Makes it a list to choose from; it unfolds when tapped. */
  options?: Option[];
}

interface Choice {
  name: string;
  legend: string;
  options: Option[];
  /** Few short options, side by side below the fields. */
  segmented?: boolean;
}

export interface PostFormProps<T> {
  fields: Field[];
  choice?: Choice;
  submit: string;
  /** What is already filled in when the form opens. */
  initial?: Values;
  check: (values: Values) => FormCheck<T>;
  /** Sends the card; answers with a problem to show, or nothing when it arrived. */
  send: (data: T) => Promise<string | undefined>;
  other?: { label: string; onPress: () => void };
}

/** Address lines to fill in, as on the back of a postcard. */
export function PostForm<T>(props: PostFormProps<T>) {
  const { fields, choice, submit, initial, check, send, other } = props;
  const [values, setValues] = useState<Values>(() => ({
    ...(choice && { [choice.name]: choice.options[0]?.value ?? '' }),
    ...initial,
  }));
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

  const question = choice && (
    <Choices {...choice} value={values[choice.name]} onChange={(v) => change(choice.name, v)} />
  );

  return (
    <View style={styles.form}>
      {problem && (
        <Text accessibilityRole="alert" style={styles.problem}>
          {problem}
        </Text>
      )}
      {choice && !choice.segmented && question}
      {fields.map(({ name, label, secret = false, options, ...input }) =>
        options ? (
          <View key={name}>
            <Folded
              legend={label}
              options={options}
              value={values[name]}
              onChange={(value) => change(name, value)}
            />
            {errors[name] && (
              <Text accessibilityRole="alert" style={styles.error}>
                {errors[name]}
              </Text>
            )}
          </View>
        ) : (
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
        ),
      )}
      {choice?.segmented && question}
      <Action label={submit} tone="primary" busy={busy} onPress={() => void post()} />
      {other && <Action label={other.label} tone="link" onPress={other.onPress} />}
    </View>
  );
}

interface ChoicesProps {
  legend: string;
  options: Option[];
  segmented?: boolean;
  value: string | undefined;
  onChange: (value: string) => void;
}

function Choices({ legend, options, segmented = false, value, onChange }: ChoicesProps) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={legend}>
      <Text style={styles.label}>{legend}</Text>
      <View style={segmented && styles.segments}>
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              onPress={() => onChange(option.value)}
              style={segmented ? [styles.segment, checked && styles.segmentChosen] : styles.option}
            >
              {segmented ? (
                <Text style={[styles.label, checked && styles.labelChosen]}>{option.label}</Text>
              ) : (
                <>
                  <View style={styles.ring}>{checked && <View style={styles.dot} />}</View>
                  <Text style={styles.text}>{option.label}</Text>
                </>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Shows only what is chosen, until someone wants something else. */
function Folded(props: ChoicesProps) {
  const [open, setOpen] = useState(false);
  const { legend, options, value, onChange } = props;
  const chosen = options.find((option) => option.value === value)?.label;
  if (open) {
    return (
      <Choices
        {...props}
        onChange={(next) => {
          onChange(next);
          setOpen(false);
        }}
      />
    );
  }
  return (
    <View>
      <Text style={styles.label}>{legend}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${legend}: ${chosen ?? ''}. Wijzigen`}
        onPress={() => setOpen(true)}
        style={[styles.input, styles.folded]}
      >
        <Text style={styles.text}>{chosen}</Text>
        <Text style={styles.label}>Wijzigen</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16 },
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
  folded: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  segments: { flexDirection: 'row', flexWrap: 'wrap', paddingTop: 8 },
  segment: {
    minHeight: 50,
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -3,
    paddingHorizontal: 12,
    borderWidth: 3,
    borderColor: colors.night,
  },
  segmentChosen: { backgroundColor: colors.door },
  labelChosen: { color: colors.paper },
});
