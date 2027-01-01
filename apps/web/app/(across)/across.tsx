import type { ReactNode } from 'react';
import { StreetHeader } from '../(street)/street-page';
import styles from './across.module.css';

/** The sky between two houses. What is said in it goes from window to window. */
export function Street({ children }: { children: ReactNode }) {
  return (
    <div className={styles.street}>
      <img
        className={styles.gable}
        src="/drawings/gable-brick.svg"
        width={200}
        height={200}
        alt=""
      />
      <img
        className={styles.gable}
        src="/drawings/gable-door.svg"
        width={200}
        height={200}
        alt=""
      />
      {children}
    </div>
  );
}

export function AcrossTop(props: {
  title: string;
  back: { href: string; label: string };
  children?: ReactNode;
}) {
  return (
    <div className={styles.top}>
      <StreetHeader back={props.back} />
      <h1>{props.title}</h1>
      {props.children}
    </div>
  );
}

/** Someone in a window, and what they say. Who is looking sits on the right. */
export function Row(props: {
  /** Nobody is there when this is missing. */
  neighbour?: number | undefined;
  lit?: boolean;
  mine?: boolean;
  children: ReactNode;
}) {
  const { neighbour, lit = false, mine = false, children } = props;
  const name =
    neighbour === undefined ? 'window-closed' : `neighbour-${neighbour}${lit ? '-lit' : ''}`;
  const picture = (drawing: string, className?: string) => (
    <img className={className} src={`/drawings/${drawing}.svg`} width={126} height={120} alt="" />
  );
  return (
    <li className={styles.row} data-mine={mine || undefined} data-lit={lit || undefined}>
      {picture(name)}
      <div className={styles.said}>{children}</div>
      {picture('window-closed', styles.opposite)}
    </li>
  );
}
