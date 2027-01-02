import {
  checkEdition,
  describeEdition,
  type Edition,
  type EditionDetail,
  editionFailureText,
  editionName,
  isPublished,
  isWaiting,
  mayApprove,
} from '@fgos/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  approveEdition,
  cancelEdition,
  composeEdition,
  renderEdition,
  reopenEdition,
} from '../../lib/edition-actions';
import { Waiting } from '../(signs)/waiting';
import { ActionButton } from '../(street)/action-button';
import street from '../(street)/street.module.css';
import { StreetHeader } from '../(street)/street-page';
import { Recompose } from './forms';
import styles from './kiosk.module.css';
import { type Article, Pages } from './pages';

export function KioskPage(props: {
  title: string;
  text?: string | undefined;
  back: { href: string; label: string };
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.page}>
      <StreetHeader back={props.back} />
      <main>
        <div className={styles.top}>
          <div>
            <h1>{props.title}</h1>
            {props.text && <p>{props.text}</p>}
          </div>
          {props.actions && <div className={styles.topActions}>{props.actions}</div>}
        </div>
        {props.children}
      </main>
    </div>
  );
}

/** The striped awning. What comes after it starts below its edge. */
export const Awning = () => <div className={styles.awning} aria-hidden="true" />;

/** The editions on their pegs. The one that lies on the counter is marked. */
export function Rail(props: {
  editions: readonly Edition[];
  openedId: string | undefined;
  withNames: boolean;
  href: (edition: Edition) => string;
  more?: ReactNode;
}) {
  const { editions, openedId, withNames, href, more } = props;
  return (
    <nav className={styles.rail} aria-label="In de kiosk">
      <ul>
        {editions.map((edition) => {
          const { tone, label } = describeEdition(edition);
          const book = edition.publicationType === 'yearbook';
          return (
            <li key={edition.id}>
              <Link
                href={href(edition)}
                scroll={false}
                data-tone={tone}
                aria-current={edition.id === openedId || undefined}
              >
                <img className={styles.peg} src="/drawings/peg.svg" width={13} height={36} alt="" />
                <span className={styles.cover} data-book={book || undefined}>
                  {edition.coverUrl && <img src={edition.coverUrl} alt="" loading="lazy" />}
                </span>
                <span className={styles.label}>
                  <strong>{editionName(edition)}</strong>
                  {withNames && <span>{edition.recipient.displayName}</span>}
                  <span className={styles.state}>{label}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {more && <p className={styles.more}>{more}</p>}
    </nav>
  );
}

/** One thing that is done only after a second look. */
function Ask(props: { label: string; text: string; children: ReactNode }) {
  return (
    <details className={styles.ask}>
      <summary>{props.label}</summary>
      <p>{props.text}</p>
      {props.children}
    </details>
  );
}

/** The opened edition on the counter: its pages, what to look at and what can be done with it. */
export function Counter(props: {
  edition: EditionDetail;
  pages: readonly { number: number; url: string; canArrange?: boolean }[];
  articles: readonly Article[];
  base: string;
  /** False when nothing can change any more, because the family was closed. */
  open: boolean;
}) {
  const { edition, pages, articles, base, open } = props;
  const { id, updatedAt, status } = edition;
  const book = edition.publicationType === 'yearbook';
  const it = book ? 'het jaarboek' : 'de krant';
  const ready = mayApprove(edition);
  const canCompose = open && edition.canCompose;
  const arranged = pages.find(({ canArrange }) => canArrange);
  const checks = status === 'review' ? checkEdition(edition) : [];
  return (
    <section className={styles.counter} aria-labelledby="toonbank">
      {isWaiting(edition) && <Waiting />}
      <div className={styles.counterInner} data-alone={pages.length === 0 || undefined}>
        {pages.length > 0 && (
          <Pages
            key={id}
            pages={pages}
            arrangeAt={`${base}/kiosk/${id}/bladzijde/`}
            articles={articles}
            square={book}
          />
        )}
        <div className={styles.about}>
          <h2 id="toonbank">{editionName(edition)} ligt op de toonbank</h2>
          <p>
            {book ? 'Een jaarboek' : 'Een krant'} voor {edition.recipient.displayName}
            {edition.title && <>, met als titel “{edition.title}”</>}.
          </p>
          {status === 'draft' && (
            <p>De bladzijden zijn er nog niet. Maak {it} op en blader erdoor.</p>
          )}
          {status === 'composing' && (
            <p role="status" className={styles.news}>
              De bladzijden worden opgemaakt. Dit duurt meestal maar even.
            </p>
          )}
          {status === 'review' && (
            <p>Blader door de proef. Na jouw ja verandert er niets meer aan {it}.</p>
          )}
          {status === 'approved' && (
            <p role="status" className={styles.news}>
              Goedgekeurd. We maken nu het bestand voor de drukker.
            </p>
          )}
          {status === 'failed' && (
            <p role="status" className={styles.news}>
              {editionFailureText(edition)}
            </p>
          )}
          {isPublished(edition) && (
            <p>
              {describeEdition(edition).label}. De hele familie kan {it} hier lezen.
            </p>
          )}
          {checks.length > 0 && (
            <ul className={styles.checks} aria-label="Nagekeken">
              {checks.map(({ good, text, messageId }) => (
                <li key={text} data-good={good || undefined}>
                  <img
                    src={`/drawings/${good ? 'good' : 'look'}.svg`}
                    width={30}
                    height={30}
                    alt=""
                  />
                  <span>
                    {text}{' '}
                    {messageId && (
                      <Link href={`${base}/berichten/${messageId}`}>Bekijk het bericht</Link>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className={styles.actions}>
            {edition.canPrint && status === 'rendered' && (
              <Link className={street.button} href={`${base}/kiosk/${id}`}>
                Laat afdrukken
              </Link>
            )}
            {isPublished(edition) && status !== 'rendered' && (
              <Link className={street.button} href={`${base}/kiosk/${id}`}>
                Volg de afdruk
              </Link>
            )}
            {open && ready && (
              <ActionButton
                action={approveEdition.bind(null, { id, updatedAt })}
                label={`Keur ${it} goed`}
                solid
              />
            )}
            {open && edition.canRender && (
              <ActionButton
                action={renderEdition.bind(null, id)}
                label="Maak het bestand opnieuw"
                solid
              />
            )}
            {canCompose && (
              <ActionButton
                action={composeEdition.bind(null, id)}
                label={status === 'draft' ? `Maak ${it} op` : 'Opnieuw opmaken'}
                solid={!ready}
              />
            )}
            {canCompose && arranged && (
              <Link
                className={styles.link}
                href={`${base}/kiosk/${id}/bladzijde/${arranged.number}`}
              >
                Wissel hoe een bladzijde hangt
              </Link>
            )}
            {pages.length > 0 && (
              <a
                className={styles.link}
                href={`${base}/kiosk/${id}/pdf`}
                target="_blank"
                rel="noreferrer"
              >
                Open als pdf
              </a>
            )}
          </div>
          {open && (canCompose || edition.canCancel || edition.canReopen) && (
            <div className={styles.later}>
              {canCompose && <Recompose key={id} edition={edition} />}
              {edition.canReopen && (
                <Ask
                  label="Toch iets verbeteren"
                  text="Dan begint een nieuwe versie met de berichten van nu. De familie leest weer mee zodra jij die goedkeurt."
                >
                  <ActionButton
                    action={reopenEdition.bind(null, id)}
                    label="Begin een nieuwe versie"
                  />
                </Ask>
              )}
              {edition.canCancel && (
                <Ask
                  label={book ? 'Leg het jaarboek weg' : 'Leg de krant weg'}
                  text="Dan verdwijnt dit uit de kiosk. Jullie berichten en foto’s blijven aan de lijn hangen."
                >
                  <ActionButton action={cancelEdition.bind(null, id)} label="Ja, leg weg" />
                </Ask>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
