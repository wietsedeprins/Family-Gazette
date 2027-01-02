import type { StatisticBar } from '@fgos/contracts';
import { cakeIcings, candlesFor } from '@fgos/design';
import type { ReactNode } from 'react';
import { StreetHeader } from '../(street)/street-page';
import styles from './bakery.module.css';

/** The shop: an awning, the morning sky, and what the page is about. */
export function BakeryPage(props: {
  title: string;
  text?: string;
  back: { href: string; label: string };
  /** Beside the title. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.page}>
      <div className={styles.awning} />
      <StreetHeader back={props.back} />
      <main>
        <div className={`${styles.wide} ${styles.top}`}>
          <div>
            <h1>{props.title}</h1>
            {props.text && <p>{props.text}</p>}
          </div>
          {props.aside}
        </div>
        {props.children}
      </main>
    </div>
  );
}

/** With as many candles as the age, and another colour for the next one. */
export function Cake(props: { age: number | null; index: number; className?: string }) {
  const name = `cake-${candlesFor(props.age)}-${props.index % cakeIcings.length}`;
  return (
    <img
      className={props.className}
      src={`/drawings/${name}.svg`}
      width={110}
      height={108}
      alt=""
    />
  );
}

/** A loaf per week. What it says shows for the last and the largest one, and for the others on hover. */
export function Loaves({ bars, label }: { bars: readonly StatisticBar[]; label: string }) {
  const highest = bars.findIndex(({ share }) => share === 1);
  return (
    <ol
      className={styles.loaves}
      aria-label={label}
      data-many={bars.length > 20 || undefined}
      tabIndex={0}
    >
      {bars.map((bar, at) => (
        <li key={bar.label} data-shown={at === highest || at === bars.length - 1 || undefined}>
          <span className={styles.loaf} style={{ height: `${bar.share * 100}%` }}>
            <b>{bar.value}</b>
          </span>
          <span className={styles.week}>{bar.label}</span>
        </li>
      ))}
    </ol>
  );
}

/** Rolls of dough on a board, the longest one first or in the order of the steps. */
export function Rolls(props: { bars: readonly StatisticBar[]; tone: 'red' | 'green' }) {
  return (
    <ul className={styles.rolls} data-tone={props.tone}>
      {props.bars.map(({ label, value, share }) => (
        <li key={label}>
          <span>{label}</span>
          <b>{value}</b>
          <span className={styles.board}>
            <span style={{ width: `${share * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}
