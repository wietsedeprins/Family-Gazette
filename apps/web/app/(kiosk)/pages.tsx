'use client';

import { type DigitalEdition, describeDay } from '@fgos/contracts';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import styles from './kiosk.module.css';

export type Article = DigitalEdition['articles'][number];

/** The pages side by side. One that is pressed opens large enough to read every word. */
export function Pages(props: {
  pages: readonly { number: number; url: string; canArrange?: boolean }[];
  /** Where a page of a proof gets another arrangement. The number comes after it. */
  arrangeAt: string;
  /** The same words without the pages. A proof has none yet. */
  articles: readonly Article[];
  square: boolean;
}) {
  const { pages, arrangeAt, articles, square } = props;
  const [at, setAt] = useState<number>();
  const [letters, setLetters] = useState(false);
  const shown = at === undefined ? undefined : pages[at];
  return (
    <div className={styles.reading}>
      <div
        className={styles.pages}
        role="region"
        aria-label="De bladzijden"
        // Scrolls sideways, also with the arrow keys.
        tabIndex={0}
      >
        {pages.map(({ number, url }, index) => (
          <button key={number} type="button" onClick={() => setAt(index)}>
            <img
              src={url}
              width={1_190}
              height={square ? 1_190 : 1_683}
              loading={index < 2 ? 'eager' : 'lazy'}
              decoding="async"
              alt={`Bladzijde ${number}, toon groot`}
            />
          </button>
        ))}
      </div>
      {at !== undefined && shown && (
        <Large
          page={shown}
          arrangeAt={shown.canArrange ? `${arrangeAt}${shown.number}` : undefined}
          count={pages.length}
          onTurn={(step) => setAt(Math.min(pages.length - 1, Math.max(0, at + step)))}
          onClose={() => setAt(undefined)}
        />
      )}
      {articles.length > 0 && (
        <button type="button" className={styles.letters} onClick={() => setLetters(true)}>
          Lees in grote letters
        </button>
      )}
      {letters && <Letters articles={articles} onClose={() => setLetters(false)} />}
    </div>
  );
}

function Large(props: {
  page: { number: number; url: string };
  arrangeAt: string | undefined;
  count: number;
  onTurn(step: 1 | -1): void;
  onClose(): void;
}) {
  const { page, arrangeAt, count, onTurn, onClose } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const open = dialog.current;
    open?.showModal();
    return () => open?.close();
  }, []);
  useEffect(() => {
    sheet.current?.scrollTo(0, 0);
  }, [page.number]);

  return (
    <dialog
      ref={dialog}
      className={styles.large}
      aria-label={`Bladzijde ${page.number} van ${count}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={({ key }) => {
        if (key === 'ArrowRight') onTurn(1);
        if (key === 'ArrowLeft') onTurn(-1);
      }}
    >
      <div className={styles.turn}>
        <button type="button" disabled={page.number === 1} onClick={() => onTurn(-1)}>
          Vorige
        </button>
        <p aria-live="polite">
          Bladzijde {page.number} van {count}
        </p>
        <button type="button" disabled={page.number === count} onClick={() => onTurn(1)}>
          Volgende
        </button>
        {arrangeAt && <Link href={arrangeAt}>Wissel de indeling</Link>}
        <button type="button" onClick={onClose}>
          Sluiten
        </button>
      </div>
      <div ref={sheet} className={styles.sheet} tabIndex={0} role="group" aria-label="De bladzijde">
        <img src={page.url} alt={`Bladzijde ${page.number}`} />
      </div>
    </dialog>
  );
}

/** What everyone wrote, large and below each other, also for who has it read aloud. */
function Letters(props: { articles: readonly Article[]; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const open = dialog.current;
    open?.showModal();
    return () => open?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={styles.large}
      aria-label="In grote letters"
      onCancel={(event) => {
        event.preventDefault();
        props.onClose();
      }}
    >
      <div className={styles.turn}>
        <button type="button" onClick={props.onClose}>
          Sluiten
        </button>
      </div>
      <div className={styles.articles} tabIndex={0} role="group" aria-label="De berichten">
        {props.articles.map(({ id, authorName, date, text, locale }) => (
          <article key={id}>
            <h2>{authorName}</h2>
            <p>{describeDay(date)}</p>
            <p lang={locale}>{text}</p>
          </article>
        ))}
      </div>
    </dialog>
  );
}
