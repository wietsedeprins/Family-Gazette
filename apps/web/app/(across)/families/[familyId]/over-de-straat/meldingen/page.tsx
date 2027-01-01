import { chatReportReasonLabels, describeReport } from '@fgos/contracts';
import { neighbourIndex } from '@fgos/design';
import type { Metadata } from 'next';
import { settleReport, setBlocked } from '../../../../../../lib/chat-actions';
import { loadBlocked, loadOpenReports } from '../../../../../../lib/chat-api';
import { loadManagedFamily, loadMembers } from '../../../../../../lib/family-api';
import { ActionButton } from '../../../../../(street)/action-button';
import { AcrossTop, Row, Street } from '../../../../across';
import styles from '../../../../across.module.css';
import { ChatPhoto } from '../../../../chat-photo';

export const metadata: Metadata = { title: 'Meldingen | Family Gazette' };

export default async function Reports(props: { params: Promise<{ familyId: string }> }) {
  const family = await loadManagedFamily((await props.params).familyId);
  const [reports, blocked, members] = await Promise.all([
    loadOpenReports(family.id),
    loadBlocked(family.id),
    loadMembers(family.id),
  ]);
  const isBlocked = (memberId: string) => blocked.some((member) => member.memberId === memberId);
  // Readers cannot write anyway, and an admin cannot be blocked.
  const writers = members.filter(
    ({ id, role }) => role === 'editor' || role === 'contributor' || isBlocked(id),
  );
  const open = family.status !== 'archived';

  return (
    <main className={styles.page}>
      <Street>
        <AcrossTop
          title="Meldingen"
          back={{
            href: `/families/${family.id}/over-de-straat`,
            label: 'Terug naar de chat',
          }}
        >
          <p>Alleen beheerders zien deze pagina. Wie iets meldde, blijft geheim.</p>
        </AcrossTop>
        <ul className={styles.talk}>
          {reports.items.map((report) => (
            <Row key={report.id} neighbour={neighbourIndex(report.authorId)} lit>
              <div className={styles.bubble}>
                {report.attachment && (
                  <ChatPhoto media={report.attachment} alt={`Foto van ${report.authorName}`} />
                )}
                {report.body && <p className={styles.words}>{report.body}</p>}
                <p className={styles.by}>
                  <strong>{report.authorName}</strong>
                </p>
                <div className={styles.verdict}>
                  <p>{describeReport(report)}</p>
                  {report.note && <p>“{report.note}”</p>}
                  {report.messageDeleted && <p>Dit bericht is intussen verwijderd.</p>}
                  {report.messageDeleted || !open ? (
                    <ActionButton
                      action={settleReport.bind(null, family.id, report, 'done')}
                      label="Afgehandeld"
                      description={`Afgehandeld: melding over ${report.authorName}, ${chatReportReasonLabels[report.reason]}`}
                    />
                  ) : (
                    <>
                      <ActionButton
                        action={settleReport.bind(null, family.id, report, 'remove')}
                        label="Verwijder het bericht"
                        description={`Verwijder het bericht van ${report.authorName}`}
                        solid
                      />
                      <ActionButton
                        action={settleReport.bind(null, family.id, report, 'dismiss')}
                        label="Laat het staan"
                        description={`Laat het bericht van ${report.authorName} staan`}
                      />
                    </>
                  )}
                </div>
              </div>
            </Row>
          ))}
        </ul>
        {reports.items.length === 0 && (
          <p className={styles.quiet}>Er is niets gemeld. Zo hoort het.</p>
        )}
      </Street>
      <section className={styles.writers} aria-labelledby="schrijvers">
        <div>
          <h2 id="schrijvers">Wie mag er schrijven?</h2>
          <p>Wie je even stil zet, kan nog wel meelezen.</p>
          {writers.length === 0 && <p>Er schrijft nog niemand anders mee.</p>}
          <ul>
            {writers.map(({ id, displayName }) => {
              const silent = isBlocked(id);
              return (
                <li key={id}>
                  <span>
                    <strong>{displayName}</strong>
                    {silent && ', staat stil'}
                  </span>
                  <ActionButton
                    action={setBlocked.bind(null, family.id, id, !silent)}
                    label={silent ? 'Laat weer schrijven' : 'Zet even stil'}
                    description={`${silent ? 'Laat weer schrijven' : 'Zet even stil'}: ${displayName}`}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </main>
  );
}
