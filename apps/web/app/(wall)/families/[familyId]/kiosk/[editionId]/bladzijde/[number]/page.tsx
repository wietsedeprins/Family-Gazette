import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { arrangePage } from '../../../../../../../../lib/edition-actions';
import { findArrangements, findEdition, loadProof } from '../../../../../../../../lib/edition-api';
import { loadFamily } from '../../../../../../../../lib/family-api';
import { StreetHeader } from '../../../../../../../(street)/street-page';
import { Arranging } from '../../../../../../arranging';
import styles from '../../../../../../wall.module.css';

export const metadata: Metadata = { title: 'De fotomuur | Family Gazette' };

/** How one page of a proof hangs, and the other ways that fit. */
export default async function Wall(props: {
  params: Promise<{ familyId: string; editionId: string; number: string }>;
}) {
  const { familyId, editionId, number } = await props.params;
  const page = Number(number);
  const [family, edition] = await Promise.all([
    loadFamily(familyId),
    findEdition(familyId, editionId),
  ]);
  if (!edition || !Number.isInteger(page) || page < 1) notFound();
  const kiosk = `/families/${family.id}/kiosk?${new URLSearchParams({
    voor: edition.recipient.id,
    krant: edition.id,
  })}`;
  // What was approved hangs as it hangs, and pages that are being made have to wait.
  if (!edition.canCompose || family.status === 'archived') redirect(kiosk);
  const [arrangements, pages] = await Promise.all([
    findArrangements(edition.id, page),
    loadProof(edition.id),
  ]);
  if (!arrangements) redirect(kiosk);
  const { updatedAt } = edition;
  return (
    <div className={styles.page}>
      <StreetHeader back={{ href: kiosk, label: 'Naar de kiosk' }} />
      <main>
        <Arranging
          key={`${edition.id} ${page}`}
          page={arrangements}
          action={arrangePage.bind(null, { id: edition.id, page, updatedAt })}
        />
        <div className={styles.skirting}>
          <nav className={styles.board} aria-labelledby="krant">
            <h2 id="krant">
              {edition.publicationType === 'yearbook' ? 'Het hele jaarboek' : 'De hele krant'}
            </h2>
            <ol className={styles.pages}>
              {pages.map((one) => {
                const picture = <img src={one.url} width={92} height={130} alt="" loading="lazy" />;
                return (
                  <li key={one.number}>
                    {one.canArrange ? (
                      <Link
                        href={`/families/${family.id}/kiosk/${edition.id}/bladzijde/${one.number}`}
                        aria-current={one.number === page ? 'page' : undefined}
                        aria-label={`Bladzijde ${one.number}`}
                      >
                        {picture}
                        {one.number}
                      </Link>
                    ) : (
                      <span className={styles.still}>
                        {picture}
                        {one.number}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
        </div>
      </main>
    </div>
  );
}
