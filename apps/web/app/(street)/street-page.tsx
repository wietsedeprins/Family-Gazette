import Link from 'next/link';
import type { ReactNode } from 'react';
import styles from './street.module.css';

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0]?.toUpperCase() ?? '')
    .join('');

export function House({ index, className }: { index?: number | undefined; className?: string }) {
  const name = index === undefined ? 'plot' : `house-${index}`;
  return (
    <img className={className} src={`/drawings/${name}.svg`} width={170} height={262} alt="" />
  );
}

/** Someone who lives in a care home: a lit window in its wall instead of a house. */
export function Flat() {
  return (
    <span className={styles.flat}>
      <img src="/drawings/window-one.svg" width={180} height={124} alt="" />
    </span>
  );
}

export function StreetHeader({ back }: { back?: { href: string; label: string } }) {
  return (
    <header className={styles.header}>
      <Link href="/" className={styles.logo}>
        Family Gazette
      </Link>
      {back && <Link href={back.href}>{back.label}</Link>}
    </header>
  );
}

/** A form with the street above it: the house it is about, or a few neighbours. */
export function StreetPage(props: {
  title: string;
  text?: string;
  back: { href: string; label: string };
  houses: (number | undefined)[];
  children: ReactNode;
}) {
  return (
    <main className={styles.page}>
      <div className={styles.sky}>
        <StreetHeader back={props.back} />
        <div className={styles.corner}>
          <div className={styles.cornerText}>
            <h1>{props.title}</h1>
            {props.text && <p>{props.text}</p>}
          </div>
          <div className={styles.cornerHouses}>
            {props.houses.map((house, place) => (
              <House key={place} index={house} />
            ))}
          </div>
        </div>
      </div>
      <div className={styles.sheet}>
        <div className={styles.column}>{props.children}</div>
      </div>
    </main>
  );
}
