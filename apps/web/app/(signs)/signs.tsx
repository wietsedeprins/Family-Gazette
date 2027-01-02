import {
  type AssistanceSettings,
  describeMaker,
  describeMessageDay,
  describePhotos,
  describeProposal,
  describeSign,
  describeSource,
  firstToReview,
  languageName,
  type LayoutRun,
  type Message,
  messageTitle,
  outsideHelp,
  outsideHelpOff,
  previewPage,
  toTranslate,
  type TranslatedMessage,
  translationFailures,
  type TranslationOverview,
} from '@fgos/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { decide, review, translate } from '../../lib/assistance-actions';
import { Photo } from '../(line)/line';
import { ActionButton } from '../(street)/action-button';
import { initials, StreetHeader } from '../(street)/street-page';
import { Improve, LayoutForm, OutsideSwitch } from './forms';
import styles from './signs.module.css';
import { Waiting } from './waiting';

export function SignsPage(props: {
  title: string;
  text: string;
  back: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <div className={styles.page}>
      <StreetHeader back={props.back} />
      <main>
        <div className={styles.top}>
          <h1>{props.title}</h1>
          <p>{props.text}</p>
        </div>
        {props.children}
      </main>
    </div>
  );
}

/** An enamel sign. What is approved has four screws, what may still come down has one. */
function Plate(props: {
  tone: 'blue' | 'yellow' | 'blank' | 'red';
  by: string;
  lang?: string;
  children: ReactNode;
}) {
  const { tone, by, lang, children } = props;
  const screws = tone === 'blue' ? 4 : tone === 'yellow' ? 1 : 0;
  return (
    <div className={styles.plate} data-tone={tone}>
      {(tone === 'blue' || tone === 'yellow') &&
        [0, 1, 2, 3].map((corner) => (
          <img
            key={corner}
            className={styles.screw}
            src={`/drawings/screw${corner < screws ? '' : '-hole'}.svg`}
            width={16}
            height={16}
            alt=""
          />
        ))}
      <p className={styles.by}>{by}</p>
      <p lang={lang} className={styles.words}>
        {children}
      </p>
    </div>
  );
}

function Portrait({ message }: { message: Message }) {
  const photo = message.media.find(({ thumbnailUrl }) => thumbnailUrl);
  return (
    <span className={styles.portrait} aria-hidden="true">
      {photo?.thumbnailUrl ? (
        <img src={photo.thumbnailUrl} width={46} height={46} alt="" loading="lazy" />
      ) : (
        initials(message.authorName)
      )}
    </span>
  );
}

/** The sign below the original, and what can be done with it. */
function Translated(props: { row: TranslatedMessage; locale: string; enabled: boolean }) {
  const { row, locale, enabled } = props;
  const { message, translation } = row;
  const sign = describeSign(row, locale);
  const may = message.canTranslate;
  const ask = (label: string, again: boolean, solid: boolean) =>
    may &&
    enabled && (
      <ActionButton
        key="ask"
        action={translate.bind(null, [message.id], locale, again)}
        label={label}
        solid={solid}
      />
    );
  if (sign.tone === 'own') return <p className={styles.note}>{sign.label}.</p>;
  if (!translation || translation.status === 'queued') {
    return (
      <>
        <Plate tone="blank" by={languageName(locale)}>
          {sign.label}
        </Plate>
        <div className={styles.actions}>
          {translation ? (
            <p role="status">Dit duurt meestal maar even.</p>
          ) : (
            ask('Vertaal dit bericht', false, true)
          )}
        </div>
      </>
    );
  }
  if (translation.status === 'failed' || translation.body === null) {
    return (
      <>
        <Plate tone="red" by={languageName(locale)}>
          {sign.label}
        </Plate>
        <p className={styles.note}>{translationFailures[translation.failure ?? 'unavailable']}</p>
        <div className={styles.actions}>{ask('Probeer opnieuw', false, true)}</div>
      </>
    );
  }
  const approved = sign.tone === 'blue';
  const seen = { id: translation.id, updatedAt: translation.updatedAt };
  return (
    <>
      <Plate tone={approved ? 'blue' : 'yellow'} by={describeMaker(translation)} lang={locale}>
        {translation.body}
      </Plate>
      {translation.outdated && (
        <p className={styles.note}>
          Het bericht veranderde nadat dit vertaald werd. Vertaal het opnieuw, of pas de vertaling
          zelf aan.
        </p>
      )}
      {may && (
        <div key={translation.updatedAt} className={styles.actions}>
          {approved ? (
            <ActionButton action={review.bind(null, seen, 'withdraw')} label="Schroef weer los" />
          ) : (
            !translation.outdated && (
              <ActionButton
                action={review.bind(null, seen, 'approve')}
                label="Schroef vast"
                solid
              />
            )
          )}
          {!approved && ask('Opnieuw vertalen', true, translation.outdated)}
          {!approved && <Improve translation={translation} />}
        </div>
      )}
    </>
  );
}

/** The wall with a sign for every message, and the one that is open large below it. */
export function Wall(props: {
  page: TranslationOverview;
  locale: string;
  enabled: boolean;
  base: string;
  opened?: string | undefined;
  cursor?: string | undefined;
}) {
  const { page, locale, enabled, base, opened, cursor } = props;
  const rows = page.items;
  const link = (query: Record<string, string>) => `${base}?${new URLSearchParams(query)}`;
  const here = (id: string) => link({ ...(cursor && { na: cursor }), bericht: id });
  const open =
    rows.find(({ message }) => message.id === opened) ?? firstToReview(rows, locale) ?? rows[0];
  const missing = toTranslate(rows, locale);
  const next = rows.find((row) => row !== open && describeSign(row, locale).tone === 'yellow');
  const photo = open?.message.media[0];

  return (
    <section className={styles.wall} aria-label="Vertalingen">
      {rows.some(({ translation }) => translation?.status === 'queued') && <Waiting />}
      <nav aria-label="Berichten" className={styles.list}>
        {rows.map((row) => {
          const { tone, label } = describeSign(row, locale);
          return (
            <Link
              key={row.message.id}
              href={here(row.message.id)}
              scroll={false}
              data-tone={tone === 'own' ? 'blank' : tone}
              aria-current={row === open || undefined}
            >
              <Portrait message={row.message} />
              <span>
                <strong>{row.message.authorName}</strong>
                <br />
                {label}
                <small>{messageTitle(row.message)}</small>
              </span>
            </Link>
          );
        })}
      </nav>
      {(missing.length > 1 || page.nextCursor || cursor) && (
        <div className={styles.more}>
          {missing.length > 1 && enabled && (
            <ActionButton
              action={translate.bind(null, missing, locale, false)}
              label={`Vertaal de ${missing.length} die nog ontbreken`}
            />
          )}
          {cursor && <Link href={base}>Naar de nieuwste berichten</Link>}
          {page.nextCursor && <Link href={link({ na: page.nextCursor })}>Oudere berichten</Link>}
        </div>
      )}
      {open ? (
        <div className={styles.open}>
          <div className={styles.window}>
            <div className={photo?.displayUrl ? styles.frame : styles.shut}>
              {photo?.displayUrl ? (
                <Photo
                  media={photo}
                  sizes="(min-width: 900px) 400px, 92vw"
                  alt={describePhotos(open.message)}
                />
              ) : (
                <img src="/drawings/window-closed.svg" width={126} height={120} alt="" />
              )}
            </div>
            <p>
              <strong>{open.message.authorName}</strong>, {describeMessageDay(open.message)}
            </p>
          </div>
          <div className={styles.plates}>
            {open.message.body && (
              <Plate tone="blue" by={describeSource(open.message)} lang={open.message.sourceLocale}>
                {open.message.body}
              </Plate>
            )}
            <Translated key={open.message.id} row={open} locale={locale} enabled={enabled} />
            {next && (
              <p className={styles.next}>
                <Link href={here(next.message.id)} scroll={false}>
                  Lees het volgende bord na
                </Link>
              </p>
            )}
          </div>
        </div>
      ) : (
        <p className={styles.note}>Er hangt nog niets aan de lijn om te vertalen.</p>
      )}
    </section>
  );
}

/** The first page in miniature. Lines stand for the words, so nobody reads them as final. */
function Preview({ run, messages }: { run: LayoutRun; messages: Map<string, Message> }) {
  const { template, headline, crops, messageIds } = previewPage(run);
  const photos = messageIds.flatMap((id) => messages.get(id)?.media.slice(0, 1) ?? []);
  return (
    <div
      className={styles.preview}
      data-template={template}
      role="img"
      aria-label="Voorbeeld van de eerste bladzijde"
    >
      {headline && (
        <p lang={run.locale} className={styles.headline}>
          {headline}
        </p>
      )}
      {photos.length > 0 && (
        <div className={styles.prints}>
          {photos.map(({ id, displayUrl }) => {
            const crop = crops.find(({ mediaId }) => mediaId === id);
            const place = crop && `${crop.focusX * 100}% ${crop.focusY * 100}%`;
            return (
              displayUrl && (
                <img key={id} src={displayUrl} alt="" style={{ objectPosition: place }} />
              )
            );
          })}
        </div>
      )}
      <span className={styles.lines} />
    </div>
  );
}

export function Layout(props: {
  familyId: string;
  recipient: { id: string; displayName: string };
  run: LayoutRun | null;
  messages: Map<string, Message>;
  period: { periodStart: string; periodEnd: string };
}) {
  const { familyId, recipient, run, messages, period } = props;
  const usable = run?.status === 'ready' && !run.outdated ? run : undefined;
  const waiting = run?.status === 'queued';
  const authorOf = (id: string) => messages.get(id)?.authorName;

  return (
    <section className={styles.layout} aria-labelledby="opmaak">
      {waiting && <Waiting />}
      <div className={styles.layoutInner} data-alone={!usable || undefined}>
        {usable && <Preview run={usable} messages={messages} />}
        <div>
          <h2 id="opmaak">Voorstellen voor de opmaak</h2>
          <p className={styles.intro}>
            Geel is tijdelijk. Er verandert niets tot jij ja zegt, en aan jullie woorden raakt
            niemand.
          </p>
          {waiting && (
            <p role="status" className={styles.state}>
              We kijken hoe alles op het blad past. Dit duurt meestal maar even.
            </p>
          )}
          {run?.status === 'failed' && (
            <p className={styles.state}>
              Het lukte niet om voorstellen te maken. Probeer het opnieuw.
            </p>
          )}
          {run?.status === 'ready' && run.outdated && (
            <p className={styles.state}>
              De berichten zijn veranderd sinds de vorige voorstellen. Vraag er nieuwe.
            </p>
          )}
          {usable && (
            <ul className={styles.posts}>
              {usable.suggestions.map(({ id, status, proposal }) => {
                const { kind, title, detail, quote } = describeProposal(proposal, authorOf);
                return (
                  <li key={id} data-status={status}>
                    <div>
                      <p>
                        <strong>{kind}</strong>
                        {status === 'accepted' && ', goedgekeurd'}
                        {status === 'rejected' && ', liever niet'}
                      </p>
                      <h3 lang={quote ? usable.locale : undefined}>
                        {quote ? `“${title}”` : title}
                      </h3>
                      <p>{detail}</p>
                    </div>
                    <div className={styles.choice}>
                      {status !== 'accepted' && (
                        <ActionButton
                          action={decide.bind(null, id, 'accept')}
                          label={status === 'rejected' ? 'Toch wel' : 'Doe maar'}
                          description={`${status === 'rejected' ? 'Toch wel' : 'Doe maar'}: ${title}`}
                          solid={status === 'pending'}
                        />
                      )}
                      {status !== 'rejected' && (
                        <ActionButton
                          action={decide.bind(null, id, 'reject')}
                          label={status === 'accepted' ? 'Toch niet' : 'Liever niet'}
                          description={`${status === 'accepted' ? 'Toch niet' : 'Liever niet'}: ${title}`}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {!waiting && (
            <LayoutForm
              familyId={familyId}
              recipientId={recipient.id}
              period={period}
              again={usable !== undefined}
            />
          )}
          <p className={styles.toKiosk}>
            <Link
              href={`/families/${familyId}/kiosk/nieuw?${new URLSearchParams({
                voor: recipient.id,
                // Accepted suggestions count for the same days only.
                ...(usable && { van: usable.periodStart, tot: usable.periodEnd }),
              })}`}
            >
              Maak de krant op in de kiosk
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}

export function OutsideHelp({ settings }: { settings: AssistanceSettings }) {
  const { tenantId, externalAiEnabled: on, canChange } = settings;
  return (
    <section className={styles.road} aria-labelledby="buitenaf">
      <div>
        <div>
          <h2 id="buitenaf">Hulp van buitenaf</h2>
          <p>{on ? outsideHelp : outsideHelpOff}</p>
        </div>
        {canChange ? (
          <OutsideSwitch tenantId={tenantId} on={on} />
        ) : (
          <p>{on ? 'Staat aan.' : 'Staat uit.'} Wie het account beheert, kan dit veranderen.</p>
        )}
      </div>
    </section>
  );
}
