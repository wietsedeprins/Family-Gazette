'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './kiosk.module.css';

/** The pages side by side. One that is pressed opens large enough to read every word. */
export function Pages(props: {
  pages: readonly { number: number; url: string }[];
  square: boolean;
}) {
  const { pages, square } = props;
  const [at, setAt] = useState<number>();
  const shown = at === undefined ? undefined : pages[at];
  return (
    <>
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
          count={pages.length}
          onTurn={(step) => setAt(Math.min(pages.length - 1, Math.max(0, at + step)))}
          onClose={() => setAt(undefined)}
        />
      )}
    </>
  );
}

function Large(props: {
  page: { number: number; url: string };
  count: number;
  onTurn(step: 1 | -1): void;
  onClose(): void;
}) {
  const { page, count, onTurn, onClose } = props;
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
