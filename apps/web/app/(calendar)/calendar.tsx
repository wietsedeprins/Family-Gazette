import type { CalendarLeaf } from '@fgos/contracts';
import { calendarLines } from '@fgos/design';
import type { CSSProperties } from 'react';
import styles from './calendar.module.css';

const at = (line: keyof typeof calendarLines): CSSProperties => ({
  top: `${calendarLines[line] * 100}%`,
});

/** The pad with one day on it. Decoration: whatever it says is also in the text of the page. */
export function Calendar(props: { head: string; number: string; foot: string }) {
  return (
    <div className={styles.calendar} aria-hidden="true">
      <img src="/drawings/calendar.svg" width={352} height={456} alt="" />
      <span className={styles.head} style={at('head')}>
        {props.head}
      </span>
      <span className={styles.number} style={at('number')}>
        {props.number}
      </span>
      <span className={styles.foot} style={at('foot')}>
        {props.foot}
      </span>
    </div>
  );
}

/** Fourteen leaves. The ones of the past are torn off. */
export const Leaves = ({ leaves }: { leaves: Pick<CalendarLeaf, 'number' | 'torn'>[] }) => (
  <div className={styles.leaves} aria-hidden="true">
    {leaves.map(({ number, torn }) => (
      <span key={number} data-torn={torn || undefined}>
        {!torn && number}
      </span>
    ))}
  </div>
);
