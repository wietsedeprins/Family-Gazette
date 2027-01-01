import {
  type ChatMessage,
  chatProblems,
  chatReportNoteMaxLength,
  type ChatReportReason,
  chatReportReasonOptions,
  chatReportReceiptSchema,
  describeChatMoment,
  describeProblem,
  reportReachesNobody,
  reportThanks,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../lib/session';
import { acrossText, Row, useHouses } from './across';
import { Action } from './action';
import { lineText } from './line';
import { pavement } from './street-screen';

export function ReportSheet(props: {
  message: ChatMessage;
  familyName: string;
  onClose: () => void;
}) {
  const { message, familyName, onClose } = props;
  const { client } = useSession();
  const { strip } = useHouses();
  const insets = useSafeAreaInsets();
  const [reason, setReason] = useState<ChatReportReason>('hurtful');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [answer, setAnswer] = useState<string>();

  const report = async () => {
    setBusy(true);
    const result = await client.request(`/chat/messages/${message.id}/reports`, {
      method: 'POST',
      body: { reason, note },
      schema: chatReportReceiptSchema,
    });
    setBusy(false);
    if (!result.ok) return setProblem(describeProblem(result.status, chatProblems));
    setAnswer(result.data.reachesAdmin ? reportThanks : reportReachesNobody);
  };

  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          bounces={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          <View style={[styles.sky, { paddingTop: insets.top + 24 }]}>
            <View style={[styles.wall, { width: strip }]} />
            <Row authorId={message.authorId}>
              <Text style={acrossText.words} numberOfLines={5}>
                {message.body || 'Een foto'}
              </Text>
              <Text style={acrossText.small}>
                <Text style={acrossText.strong}>{message.authorName}</Text>
                {`, ${describeChatMoment(message)}`}
              </Text>
            </Row>
          </View>
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
            <Text accessibilityRole="header" style={acrossText.heading}>
              {answer ? 'Gemeld' : 'Bericht melden'}
            </Text>
            {answer ? (
              <>
                <Text accessibilityLiveRegion="polite" style={acrossText.body}>
                  {answer}
                </Text>
                <Action label="Terug naar de chat" tone="primary" onPress={onClose} />
              </>
            ) : (
              <>
                <Text style={acrossText.body}>
                  Enkel de beheerder van {familyName} krijgt dit te zien. {message.authorName} weet
                  niet dat jij het meldt.
                </Text>
                <View
                  accessibilityRole="radiogroup"
                  accessibilityLabel="Wat is er mis?"
                  style={styles.reasons}
                >
                  <Text style={[acrossText.body, acrossText.strong]}>Wat is er mis?</Text>
                  {chatReportReasonOptions.map(({ value, label }) => {
                    const checked = value === reason;
                    return (
                      <Pressable
                        key={value}
                        accessibilityRole="radio"
                        accessibilityState={{ checked }}
                        onPress={() => setReason(value)}
                        style={[styles.reason, checked && styles.checked]}
                      >
                        <View style={[styles.ring, checked && styles.ringChecked]}>
                          {checked && <View style={styles.dot} />}
                        </View>
                        <Text style={[acrossText.body, acrossText.strong, checked && styles.light]}>
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={[acrossText.body, acrossText.strong]}>
                  Wil je er iets bij zeggen? Dat hoeft niet.
                </Text>
                <TextInput
                  accessibilityLabel="Wil je er iets bij zeggen? Dat hoeft niet."
                  multiline
                  maxLength={chatReportNoteMaxLength}
                  value={note}
                  onChangeText={setNote}
                  textAlignVertical="top"
                  style={[acrossText.body, styles.note]}
                />
                {problem && (
                  <Text accessibilityRole="alert" style={lineText.problem}>
                    {problem}
                  </Text>
                )}
                <Action
                  label="Meld het bericht"
                  tone="primary"
                  busy={busy}
                  onPress={() => void report()}
                />
                <Action label="Toch niet" tone="link" onPress={onClose} />
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: pavement },
  content: { flexGrow: 1 },
  sky: { paddingBottom: 24, backgroundColor: colors.noon },
  wall: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: colors.brick },
  sheet: {
    flexGrow: 1,
    gap: 16,
    padding: 24,
    borderTopWidth: 12,
    borderTopColor: colors.paper,
    backgroundColor: pavement,
  },
  reasons: { gap: 8 },
  reason: {
    minHeight: 52,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.paper,
  },
  checked: { backgroundColor: colors.night },
  light: { color: colors.paper },
  ring: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.night,
  },
  ringChecked: { borderColor: colors.paper, backgroundColor: colors.paper },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.mailbox },
  note: { minHeight: 76, padding: 12, borderRadius: 10, backgroundColor: colors.paper },
});
