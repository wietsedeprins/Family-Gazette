import { localeLabels, localeSchema } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { loadAssistance, loadTranslations } from '../../../../../../lib/assistance-api';
import { loadFamily } from '../../../../../../lib/family-api';
import { OutsideHelp, SignsPage, Wall } from '../../../../signs';
import styles from '../../../../signs.module.css';

export const metadata: Metadata = { title: 'Vertalingen | Family Gazette' };

/** All messages in one language, for everyone who writes. */
export default async function Translations(props: {
  params: Promise<{ familyId: string; locale: string }>;
  searchParams: Promise<{ na?: string | string[]; bericht?: string | string[] }>;
}) {
  const [{ familyId, locale }, { na, bericht }] = await Promise.all([
    props.params,
    props.searchParams,
  ]);
  if (!localeSchema.safeParse(locale).success) notFound();
  const cursor = typeof na === 'string' ? na : undefined;
  const family = await loadFamily(familyId);
  const [page, settings] = await Promise.all([
    loadTranslations(family.id, locale, cursor),
    loadAssistance(family.id),
  ]);
  const all = `/families/${family.id}/vertalen`;

  return (
    <SignsPage
      title={`Jullie berichten in het ${localeLabels[locale]}`}
      text="Software maakt een eerste vertaling. Pas als een van jullie het bord vastschroeft, komt ze in de krant."
      back={{ href: `/families/${family.id}/berichten`, label: 'Terug naar de waslijn' }}
    >
      <nav aria-label="Talen" className={styles.languages}>
        {Object.entries(localeLabels).map(([value, label]) => (
          <Link key={value} href={`${all}/${value}`} aria-current={value === locale || undefined}>
            {label}
          </Link>
        ))}
      </nav>
      <Wall
        page={page}
        locale={locale}
        enabled={settings.externalAiEnabled && family.status !== 'archived'}
        base={`${all}/${locale}`}
        cursor={cursor}
        opened={typeof bericht === 'string' ? bericht : undefined}
      />
      <OutsideHelp settings={settings} />
    </SignsPage>
  );
}
