import { type Edition, firstToOpen } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { findEdition, loadEditions, loadPages, loadReceiver } from '../../../../../lib/edition-api';
import { loadFamily } from '../../../../../lib/family-api';
import street from '../../../../(street)/street.module.css';
import { Awning, Counter, KioskPage, Rail } from '../../../kiosk';
import styles from '../../../kiosk.module.css';

export const metadata: Metadata = { title: 'De kiosk | Family Gazette' };

const one = (value: string | string[] | undefined) =>
  typeof value === 'string' && value !== '' ? value : undefined;

/** Every gazette and yearbook of the family, or of one person with `voor`. */
export default async function Kiosk(props: {
  params: Promise<{ familyId: string }>;
  searchParams: Promise<Partial<Record<'voor' | 'krant' | 'na', string | string[]>>>;
}) {
  const [{ familyId }, query] = await Promise.all([props.params, props.searchParams]);
  const [receiverId, chosen, cursor] = [one(query.voor), one(query.krant), one(query.na)];
  const family = await loadFamily(familyId);
  const open = family.status !== 'archived';
  const makes = family.role === 'family_admin' || family.role === 'editor';
  const base = `/families/${family.id}`;
  const [receiver, editions, asked] = await Promise.all([
    // Who only reads does not see the addresses, and gets the gazettes of everyone.
    receiverId && makes ? loadReceiver(family.id, receiverId) : undefined,
    loadEditions(family.id, { recipientId: receiverId, cursor }),
    chosen ? findEdition(family.id, chosen) : undefined,
  ]);
  const first = firstToOpen(editions.items);
  const opened = asked ?? (first && (await findEdition(family.id, first.id)));
  const pages = opened && (await loadPages(opened));

  const link = (change: Record<string, string | undefined>) => {
    const entries = Object.entries({ voor: receiverId, ...change });
    const found = entries.filter((entry): entry is [string, string] => entry[1] !== undefined);
    return `${base}/kiosk?${new URLSearchParams(found)}`;
  };
  const make = (kind: string) =>
    `${base}/kiosk/nieuw?${new URLSearchParams({ soort: kind, ...(receiverId && { voor: receiverId }) })}`;

  return (
    <KioskPage
      title={receiver ? `De gazetten van ${receiver.displayName}` : `De kiosk van ${family.name}`}
      back={{ href: base, label: `Naar de straat van ${family.name}` }}
      actions={
        makes &&
        open && (
          <>
            <Link href={make('krant')} className={street.button}>
              Nieuwe krant
            </Link>
            <Link href={make('jaarboek')} className={street.across}>
              Jaarboek maken
            </Link>
          </>
        )
      }
    >
      <Awning />
      <div className={styles.stand}>
        {editions.items.length > 0 ? (
          <Rail
            editions={editions.items}
            openedId={opened?.id}
            withNames={!receiver}
            href={(edition: Edition) => link({ na: cursor, krant: edition.id })}
            more={
              (cursor || editions.nextCursor) && (
                <>
                  {cursor && <Link href={link({})}>Naar de nieuwste</Link>}
                  {editions.nextCursor && (
                    <Link href={link({ na: editions.nextCursor })}>Oudere kranten</Link>
                  )}
                </>
              )
            }
          />
        ) : (
          <div className={styles.empty}>
            <img src="/drawings/kiosk.svg" width={420} height={460} alt="" />
            <p>
              {makes && open
                ? 'De kiosk gaat net open. Maak een eerste krant van wat er aan de waslijn hangt.'
                : 'De kiosk gaat net open. Zodra een krant is goedgekeurd, hangt ze hier.'}
            </p>
          </div>
        )}
      </div>
      {opened && (
        <Counter
          edition={opened}
          pages={pages?.pages ?? []}
          articles={pages?.articles ?? []}
          base={base}
          open={open}
        />
      )}
    </KioskPage>
  );
}
