import { describeSign, languageName, previewPage, suggestPeriod } from '@fgos/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  loadAssistance,
  loadLayout,
  loadMentioned,
  loadTranslations,
} from '../../../../../../lib/assistance-api';
import { loadReceiver } from '../../../../../../lib/edition-api';
import { loadFamily } from '../../../../../../lib/family-api';
import { Layout, OutsideHelp, SignsPage, Wall } from '../../../../signs';

export const metadata: Metadata = { title: 'De krant klaarmaken | Family Gazette' };

/** Everything that waits for a yes before someone's gazette is composed. */
export default async function PrepareGazette(props: {
  params: Promise<{ familyId: string; recipientId: string }>;
  searchParams: Promise<{ na?: string | string[]; bericht?: string | string[] }>;
}) {
  const [{ familyId, recipientId }, { na, bericht }] = await Promise.all([
    props.params,
    props.searchParams,
  ]);
  const cursor = typeof na === 'string' ? na : undefined;
  const family = await loadFamily(familyId);
  if (family.role !== 'family_admin' && family.role !== 'editor') notFound();
  const recipient = await loadReceiver(family.id, recipientId);
  const { locale, displayName } = recipient;
  const [page, settings, { run }] = await Promise.all([
    loadTranslations(family.id, locale, cursor),
    loadAssistance(family.id),
    loadLayout(family.id, recipient.id),
  ]);
  const mentioned = run
    ? [
        ...previewPage(run).messageIds,
        ...run.suggestions.flatMap(({ proposal }) =>
          'messageId' in proposal ? [proposal.messageId] : [],
        ),
      ]
    : [];
  const messages = await loadMentioned(mentioned);
  const foreign =
    cursor !== undefined || page.items.some((row) => describeSign(row, locale).tone !== 'own');

  return (
    <SignsPage
      title={foreign ? `${displayName} leest ${languageName(locale)}` : `Krant voor ${displayName}`}
      text={
        foreign
          ? 'Pas als een van jullie een bord vastschroeft, komt die vertaling in de krant.'
          : 'Bekijk hoe jullie berichten straks op het blad passen.'
      }
      back={{ href: `/families/${family.id}`, label: `Naar de straat van ${family.name}` }}
    >
      {foreign && (
        <Wall
          page={page}
          locale={locale}
          enabled={settings.externalAiEnabled && family.status !== 'archived'}
          base={`/families/${family.id}/krant/${recipient.id}`}
          cursor={cursor}
          opened={typeof bericht === 'string' ? bericht : undefined}
        />
      )}
      {family.status !== 'archived' && (
        <Layout
          familyId={family.id}
          recipient={recipient}
          run={run}
          messages={messages}
          period={run ?? suggestPeriod('gazette', family.createdAt)}
        />
      )}
      <OutsideHelp settings={settings} />
    </SignsPage>
  );
}
