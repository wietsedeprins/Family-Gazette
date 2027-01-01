import { type ChatMessage, describeChatMoment, type Media } from '@fgos/contracts';
import { colors } from '@fgos/design';
import { memo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { acrossText, Row } from './across';
import { Photo } from './line';

export interface BubbleActions {
  onEdit(message: ChatMessage): void;
  onDelete(message: ChatMessage): void;
  onReport(message: ChatMessage): void;
  onPhoto(media: Media): void;
}

export function BubblePhoto({ media, label }: { media: Media; label: string }) {
  const shape = media.width && media.height ? media.width / media.height : 4 / 3;
  return (
    <Photo
      media={media}
      size="thumbnail"
      style={{ ...styles.photo, aspectRatio: Math.max(0.7, shape) }}
      label={label}
    />
  );
}

/** One message. Draws again only when something about it changes. */
export const Bubble = memo(function Bubble(
  props: BubbleActions & { message: ChatMessage; mine: boolean; lit: boolean },
) {
  const { message, mine, lit, onEdit, onDelete, onReport, onPhoto } = props;
  const { body, attachment, authorId, authorName, deleted } = message;
  const [open, setOpen] = useState(false);
  if (deleted) {
    return (
      <Row mine={mine}>
        <Text style={acrossText.small}>
          {mine ? 'Jouw bericht is verwijderd.' : `Een bericht van ${authorName} is verwijderd.`}
        </Text>
      </Row>
    );
  }
  const choice = (label: string, act: (message: ChatMessage) => void) => (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        setOpen(false);
        act(message);
      }}
      style={styles.choice}
    >
      <Text style={[acrossText.small, acrossText.strong, styles.underlined]}>{label}</Text>
    </Pressable>
  );
  return (
    <Row authorId={authorId} mine={mine} lit={lit}>
      {attachment && (
        <Pressable accessibilityRole="imagebutton" onPress={() => onPhoto(attachment)}>
          <BubblePhoto media={attachment} label={`Foto van ${authorName}`} />
        </Pressable>
      )}
      {body !== '' && <Text style={acrossText.words}>{body}</Text>}
      <View style={styles.by}>
        <Text style={[acrossText.small, styles.name]}>
          <Text style={acrossText.strong}>{mine ? 'Jij' : authorName}</Text>
          {`, ${describeChatMoment(message)}`}
        </Text>
        {(message.canEdit || message.canDelete || message.canReport) && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Meer over dit bericht van ${mine ? 'jou' : authorName}`}
            accessibilityState={{ expanded: open }}
            onPress={() => setOpen(!open)}
            hitSlop={{ top: 8, bottom: 8 }}
            style={styles.more}
          >
            <Svg viewBox="0 0 44 32" width={44} height={32}>
              {[13, 22, 31].map((x) => (
                <Circle key={x} cx={x} cy={16} r={3} fill={colors.night} />
              ))}
            </Svg>
          </Pressable>
        )}
      </View>
      {open && (
        <View style={styles.choices}>
          {message.canEdit && choice('Aanpassen', onEdit)}
          {message.canDelete && choice('Verwijderen', onDelete)}
          {message.canReport && choice('Melden', onReport)}
        </View>
      )}
    </Row>
  );
});

const styles = StyleSheet.create({
  // Gives the bubble its width: a picture has none of its own.
  photo: { width: 480, maxWidth: '100%', marginBottom: 8 },
  by: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 3,
  },
  name: { flexShrink: 1 },
  more: { marginRight: -10 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18 },
  choice: { minHeight: 44, justifyContent: 'center' },
  underlined: { textDecorationLine: 'underline' },
});
