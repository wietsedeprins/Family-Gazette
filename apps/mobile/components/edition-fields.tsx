import { colors } from '@fgos/design';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { kioskText } from './kiosk';

/** A few answers to pick one from, as tickets side by side. */
export function Tickets(props: {
  legend: string;
  options: readonly { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  const { legend, options, value, onChange } = props;
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={legend} style={styles.field}>
      <Text style={kioskText.strong}>{legend}</Text>
      <View style={styles.tickets}>
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              onPress={() => onChange(option.value)}
              style={[styles.ticket, checked && styles.chosen]}
            >
              <Text style={[kioskText.strong, checked && styles.light]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const groupings = [
  { value: 'month', label: 'Per maand' },
  { value: 'topic', label: 'Per onderwerp' },
];

export interface Wishes {
  title: string;
  grouping: 'month' | 'topic';
}

/** What a person may choose about the pages. Only a yearbook has chapters to choose. */
export function EditionWishes(props: {
  book: boolean;
  value: Wishes;
  onChange: (value: Wishes) => void;
}) {
  const { book, value, onChange } = props;
  return (
    <>
      <View style={styles.field}>
        <Text style={kioskText.strong}>Titel, als je wil</Text>
        <TextInput
          accessibilityLabel="Titel, als je wil"
          value={value.title}
          onChangeText={(title) => onChange({ ...value, title })}
          maxLength={60}
          placeholder={book ? 'Het jaar van oma' : 'De Gazet van oma'}
          placeholderTextColor="#5B6785"
          style={[kioskText.body, styles.input]}
        />
      </View>
      {book && (
        <Tickets
          legend="Hoofdstukken"
          options={groupings}
          value={value.grouping}
          onChange={(grouping) =>
            onChange({ ...value, grouping: grouping === 'topic' ? 'topic' : 'month' })
          }
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  tickets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  ticket: {
    minHeight: 46,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 3,
    borderColor: colors.night,
    borderRadius: 6,
    backgroundColor: colors.paper,
  },
  chosen: { backgroundColor: colors.night },
  light: { color: colors.paper },
  input: {
    minHeight: 52,
    paddingHorizontal: 12,
    borderWidth: 3,
    borderColor: colors.night,
    borderRadius: 6,
    backgroundColor: colors.paper,
  },
});
