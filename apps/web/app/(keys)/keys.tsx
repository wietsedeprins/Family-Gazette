import { type KeyMetal, type KeyShape } from '@fgos/design';
import type { ReactNode } from 'react';
import { StreetHeader } from '../(street)/street-page';
import type { AdminListRow } from '../../lib/admin-api';
import Link from 'next/link';
import styles from './keys.module.css';

/** Only to look at: what a key is for stands on its tag. */
export function Key(props: { shape: KeyShape; metal?: KeyMetal; className?: string | undefined }) {
  const { shape, metal = 'gold', className } = props;
  return (
    <img
      className={className}
      src={`/drawings/key-${shape}-${metal}.svg`}
      width={110}
      height={256}
      alt=""
    />
  );
}

/** One large key on the back of the cabinet, and what it is about on a tag next to it. */
export function KeyPage(props: {
  title: string;
  text: string;
  back: { href: string; label: string };
  tag: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={styles.cabinet}>
      <StreetHeader back={props.back} />
      <main>
        <div className={styles.top}>
          <h1>{props.title}</h1>
          <p>{props.text}</p>
        </div>
        <div className={styles.borrowed}>
          <Key shape="clover" className={styles.large} />
          <div className={styles.tag}>{props.tag}</div>
        </div>
        {props.children}
      </main>
    </div>
  );
}

/** A page of the office: a title, and below it lines on paper. */
export function OfficePage(props: {
  title: string;
  text?: string;
  back: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <div className={styles.office}>
      <StreetHeader back={props.back} />
      <main className={styles.wide}>
        <div className={styles.top}>
          <h1>{props.title}</h1>
          {props.text && <p>{props.text}</p>}
        </div>
        {props.children}
      </main>
    </div>
  );
}

export function SearchForm(props: { action: string; label: string; value?: string | undefined }) {
  return (
    <form action={props.action} role="search" className={styles.search}>
      <label htmlFor="zoek">{props.label}</label>
      <div>
        <input id="zoek" name="q" type="search" maxLength={254} defaultValue={props.value} />
        <button type="submit">Zoek</button>
      </div>
    </form>
  );
}

export function Rows({ items, label }: { items: readonly AdminListRow[]; label: string }) {
  return (
    <ul className={styles.rows} aria-label={label}>
      {items.map(({ id, title, state, facts, familyId }) => (
        <li key={id}>
          <div>
            <b>{title}</b>
            <p>{facts.join(' · ')}</p>
          </div>
          {state && <strong>{state}</strong>}
          {familyId && (
            <Link href={`/beheer/leen/${familyId}`} aria-label={`Leen de sleutel, ${title}`}>
              Leen de sleutel
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
