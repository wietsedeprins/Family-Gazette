import { adminKeyNames } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { type AdminList, adminLists, isAdminList } from '../../../../lib/admin-api';
import { OfficePage, Rows, SearchForm } from '../../keys';
import styles from '../../keys.module.css';

const titles: Record<AdminList, string> = {
  mensen: adminKeyNames.people,
  families: adminKeyNames.families,
  accounts: adminKeyNames.accounts,
  kranten: adminKeyNames.editions,
  abonnementen: adminKeyNames.subscriptions,
  logboek: adminKeyNames.auditLogs,
};
const searches: Record<AdminList, string> = {
  mensen: 'Zoek een naam, een volledig e-mailadres of een nummer',
  families: 'Zoek een naam of een nummer',
  accounts: 'Zoek een naam of een nummer',
  kranten: 'Zoek een familie of een nummer',
  abonnementen: 'Zoek een familie of een nummer',
  logboek: 'Zoek wat er gebeurde, zoals support',
};
/** The ones that somebody looks for. The word in the address is the status in the API. */
const states: Partial<Record<AdminList, Record<string, string>>> = {
  mensen: { leaving: 'Wil weg', disabled: 'Uitgeschakeld' },
  families: { paused: 'Gepauzeerd', archived: 'Opgeheven' },
  accounts: { suspended: 'Geblokkeerd', closed: 'Gesloten' },
  kranten: { failed: 'Mislukt', review: 'Wordt nagelezen', rendered: 'Goedgekeurd' },
  abonnementen: { active: 'Loopt', past_due: 'Niet betaald', cancelled: 'Gestopt' },
};
type Props = {
  params: Promise<{ lijst: string }>;
  searchParams: Promise<Partial<Record<'q' | 'stand' | 'na', string | string[]>>>;
};
const one = (value: string | string[] | undefined) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lijst } = await params;
  return { title: `${isAdminList(lijst) ? titles[lijst] : 'Beheer'} | Family Gazette` };
}

export default async function ListPage({ params, searchParams }: Props) {
  const { lijst } = await params;
  if (!isAdminList(lijst)) notFound();
  const query = await searchParams;
  const choices = states[lijst] ?? {};
  const wanted = one(query.stand);
  const status = wanted && Object.hasOwn(choices, wanted) ? wanted : undefined;
  const q = one(query.q)?.slice(0, 254);
  const cursor = one(query.na);
  const { items, nextCursor } = await adminLists[lijst]({ q, status, cursor });
  const link = (change: { stand?: string | undefined; na?: string }) => {
    const entries = Object.entries({ q, stand: status, ...change });
    const found = entries.filter((entry): entry is [string, string] => entry[1] !== undefined);
    return `/beheer/${lijst}?${new URLSearchParams(found)}`;
  };
  return (
    <OfficePage title={titles[lijst]} back={{ href: '/beheer', label: 'Naar de sleutelkast' }}>
      <SearchForm action={`/beheer/${lijst}`} label={searches[lijst]} value={q} />
      {Object.keys(choices).length > 0 && (
        <nav aria-label="Stand" className={styles.filters}>
          {[['', 'Alles'], ...Object.entries(choices)].map(([value, label]) => (
            <Link
              key={value}
              href={link({ stand: value || undefined })}
              scroll={false}
              aria-current={(value || undefined) === status ? 'true' : undefined}
            >
              {label}
            </Link>
          ))}
        </nav>
      )}
      {items.length === 0 ? <p>Hier hangt niets.</p> : <Rows items={items} label={titles[lijst]} />}
      {(cursor || nextCursor) && (
        <p className={styles.more}>
          {cursor && <Link href={link({})}>Naar de nieuwste</Link>}
          {nextCursor && <Link href={link({ na: nextCursor })}>Ouder</Link>}
        </p>
      )}
    </OfficePage>
  );
}
