import type { ReactNode } from 'react';
import styles from './post.module.css';

/** Message on the left, stamp and address lines on the right, like a real card. */
export function Postcard(props: { title: string; text: string; children: ReactNode }) {
  return (
    <main className={styles.card}>
      <div className={styles.message}>
        <h1>{props.title}</h1>
        <p>{props.text}</p>
        <img src="/drawings/postmark.svg" width={240} height={100} alt="" />
      </div>
      <div className={styles.address}>
        <img className={styles.stamp} src="/drawings/stamp.svg" width={92} height={108} alt="" />
        {props.children}
      </div>
    </main>
  );
}
