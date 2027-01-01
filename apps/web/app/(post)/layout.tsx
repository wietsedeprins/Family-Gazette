import Link from 'next/link';
import type { ReactNode } from 'react';
import styles from './post.module.css';

export default function PostLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href="/">Family Gazette</Link>
      </header>
      {children}
      <div className={styles.airmail} />
    </div>
  );
}
