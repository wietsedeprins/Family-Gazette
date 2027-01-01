import {
  type BlockedChatMember,
  blockedChatMemberPageSchema,
  chatProblems,
  type ChatReport,
  chatReportPageSchema,
  chatReportSchema,
  describeProblem,
  describeReport,
  type Family,
  type FamilyMember,
  familyMemberPageSchema,
  familySchema,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { z } from 'zod';
import { AcrossScreen, acrossText, Row, useHouses } from '../../../components/across';
import { Action } from '../../../components/action';
import { BubblePhoto } from '../../../components/bubble';
import { lineText } from '../../../components/line';
import { pavement } from '../../../components/street-screen';
import type { ApiClient, ApiResult } from '../../../lib/api-client';
import { useSession } from '../../../lib/session';
import { useLoaded } from '../../../lib/use-loaded';

interface Desk {
  family: Family;
  reports: ChatReport[];
  blocked: BlockedChatMember[];
  members: FamilyMember[];
}

/** For an admin of the family: what was reported, and who may write. */
export default function ReportsScreen() {
  const { familyId } = useLocalSearchParams<{ familyId: string }>();
  const { client } = useSession();
  const { strip } = useHouses();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const path = `/families/${encodeURIComponent(familyId)}`;
  const read = useCallback(
    async (api: ApiClient): Promise<ApiResult<Desk>> => {
      const [family, reports, blocked, members] = await Promise.all([
        api.request(path, { schema: familySchema }),
        api.request(`${path}/chat/reports?limit=100`, { schema: chatReportPageSchema }),
        api.request(`${path}/chat/blocked-members?limit=100`, {
          schema: blockedChatMemberPageSchema,
        }),
        api.request(`${path}/members?limit=100`, { schema: familyMemberPageSchema }),
      ]);
      if (!family.ok) return family;
      if (!reports.ok) return reports;
      if (!blocked.ok) return blocked;
      if (!members.ok) return members;
      return {
        ok: true,
        data: {
          family: family.data,
          reports: reports.data.items,
          blocked: blocked.data.items,
          members: members.data.items,
        },
      };
    },
    [path],
  );
  const { data, problem, load } = useLoaded(read);

  const act = async (work: () => Promise<ApiResult<unknown>>) => {
    setBusy(true);
    const result = await work();
    setRefusal(result.ok ? undefined : describeProblem(result.status, chatProblems));
    await load();
    setBusy(false);
  };
  const settle = (report: ChatReport, outcome: 'dismissed' | 'handled') =>
    client.request(`/chat/reports/${report.id}/resolve`, {
      method: 'POST',
      body: { outcome },
      schema: chatReportSchema,
    });
  const remove = async (report: ChatReport): Promise<ApiResult<unknown>> => {
    const removed = await client.request(`/chat/messages/${report.messageId}`, {
      method: 'DELETE',
      schema: z.undefined(),
    });
    // Gone already is just as good.
    return removed.ok || removed.status === 404 ? settle(report, 'handled') : removed;
  };
  const setBlocked = (memberId: string, blocked: boolean) =>
    client.request(`${path}/chat/blocked-members/${memberId}`, {
      method: blocked ? 'PUT' : 'DELETE',
      schema: z.undefined(),
    });

  const isBlocked = (id: string) => data?.blocked.some(({ memberId }) => memberId === id) ?? false;
  const writers = data?.members.filter(
    ({ id, role }) => role === 'editor' || role === 'contributor' || isBlocked(id),
  );
  const open = data?.family.status !== 'archived';
  const shownProblem = refusal ?? problem;
  return (
    <AcrossScreen title="Meldingen" text="Alleen beheerders zien dit">
      <ScrollView contentContainerStyle={styles.content}>
        {shownProblem && (
          <Text accessibilityRole="alert" style={lineText.problem}>
            {shownProblem}
          </Text>
        )}
        {!data &&
          (problem ? (
            <View style={{ marginHorizontal: strip + 12 }}>
              <Action label="Opnieuw proberen" tone="primary" onPress={() => void load()} />
            </View>
          ) : (
            <ActivityIndicator color={colors.night} size="large" />
          ))}
        {data && (
          <View style={styles.talk}>
            {data.reports.length === 0 && (
              <Text style={[acrossText.body, styles.quiet, { marginHorizontal: strip + 12 }]}>
                Er is niets gemeld. Zo hoort het.
              </Text>
            )}
            {data.reports.map((report) => (
              <Row key={report.id} authorId={report.authorId} lit>
                {report.attachment && (
                  <BubblePhoto media={report.attachment} label={`Foto van ${report.authorName}`} />
                )}
                {report.body !== '' && <Text style={acrossText.words}>{report.body}</Text>}
                <Text style={[acrossText.small, acrossText.strong]}>{report.authorName}</Text>
                <View style={styles.verdict}>
                  <Text style={acrossText.small}>{describeReport(report)}</Text>
                  {report.note && <Text style={acrossText.small}>“{report.note}”</Text>}
                  {report.messageDeleted && (
                    <Text style={acrossText.small}>Dit bericht is intussen verwijderd.</Text>
                  )}
                  {report.messageDeleted || !open ? (
                    <Action
                      label="Afgehandeld"
                      tone="link"
                      busy={busy}
                      onPress={() => void act(() => settle(report, 'handled'))}
                    />
                  ) : (
                    <>
                      <Action
                        label="Verwijder het bericht"
                        tone="primary"
                        busy={busy}
                        onPress={() => void act(() => remove(report))}
                      />
                      <Action
                        label="Laat het staan"
                        tone="link"
                        busy={busy}
                        onPress={() => void act(() => settle(report, 'dismissed'))}
                      />
                    </>
                  )}
                </View>
              </Row>
            ))}
          </View>
        )}
        {writers && (
          <View style={[styles.writers, { paddingBottom: insets.bottom + 28 }]}>
            <Text accessibilityRole="header" style={acrossText.heading}>
              Wie mag er schrijven?
            </Text>
            <Text style={acrossText.body}>
              {writers.length > 0
                ? 'Wie je even stil zet, kan nog wel meelezen.'
                : 'Er schrijft nog niemand anders mee.'}
            </Text>
            {writers.map(({ id, displayName }) => (
              <View key={id} style={styles.writer}>
                <Text style={[acrossText.body, acrossText.strong, styles.name]}>
                  {displayName}
                  {isBlocked(id) && ', staat stil'}
                </Text>
                <Action
                  label={isBlocked(id) ? 'Laat weer schrijven' : 'Zet even stil'}
                  tone="link"
                  busy={busy}
                  onPress={() => void act(() => setBlocked(id, !isBlocked(id)))}
                />
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </AcrossScreen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1 },
  talk: { flexGrow: 1, paddingVertical: 16 },
  quiet: { textAlign: 'center' },
  verdict: {
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 2,
    borderTopColor: colors.night,
  },
  writers: {
    gap: 8,
    padding: 24,
    borderTopWidth: 12,
    borderTopColor: colors.paper,
    backgroundColor: pavement,
  },
  writer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  name: { flexGrow: 1, flexShrink: 1 },
});
