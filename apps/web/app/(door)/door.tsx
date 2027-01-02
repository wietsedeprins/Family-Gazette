import Link from 'next/link';
import type { ReactNode } from 'react';
import type { LegalText } from '../../lib/legal-texts';
import styles from './door.module.css';

const pages = [
  { href: '/contact', label: 'Contact' },
  { href: '/juridisch', label: 'Juridisch' },
  { href: '/privacy', label: 'Privacy' },
] as const;
type Here = (typeof pages)[number]['href'];

/** The wall, the door or the window that a page is about, with the way to the other two. */
export function DoorPage(props: {
  here: Here;
  ground: 'wall' | 'door' | 'night';
  children: ReactNode;
}) {
  return (
    <div className={styles.page} data-ground={props.ground}>
      <header className={`${styles.wide} ${styles.header}`}>
        <Link href="/" className={styles.logo}>
          Family Gazette
        </Link>
        <nav aria-label="Over ons">
          {pages.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={href === props.here ? 'page' : undefined}>
              {label}
            </Link>
          ))}
        </nav>
      </header>
      <main>{props.children}</main>
    </div>
  );
}

/** Something that is not known yet. Looks unfinished on purpose. */
export const Missing = ({ children }: { children: ReactNode }) => (
  <span className={styles.missing}>{children}</span>
);

/** As long as no lawyer read the words. */
export const Draft = () => (
  <p>
    <Missing>Ontwerptekst. Een jurist leest hem nog na.</Missing>
  </p>
);

export const Paragraphs = ({ text }: Pick<LegalText, 'text'>) =>
  text.map((paragraph) => <p key={paragraph}>{paragraph}</p>);

/** What something is on the left, and what there is to say about it on the right. */
export const Facts = ({ facts }: { facts: readonly { term: string; value: ReactNode }[] }) => (
  <dl className={styles.facts}>
    {facts.map(({ term, value }) => (
      <div key={term}>
        <dt>{term}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);
