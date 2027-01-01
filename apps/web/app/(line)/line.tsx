import {
  describeMessageDay,
  describePhotos,
  type Media,
  type Message,
  messageTypeLabels,
} from '@fgos/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { StreetHeader } from '../(street)/street-page';
import styles from './line.module.css';

const Peg = () => (
  <img className={styles.peg} src="/drawings/peg.svg" width={13} height={36} alt="" />
);

/** One picture in the size that fits; the worker made two of them. */
export function Photo({ media, sizes, alt = '' }: { media: Media; sizes: string; alt?: string }) {
  const { width, height, thumbnailUrl, displayUrl } = media;
  if (!width || !height || !thumbnailUrl || !displayUrl) return <span />;
  const widthOf = (side: number) => Math.round(width * Math.min(1, side / Math.max(width, height)));
  return (
    <img
      src={displayUrl}
      srcSet={`${thumbnailUrl} ${widthOf(480)}w, ${displayUrl} ${widthOf(1600)}w`}
      sizes={sizes}
      width={width}
      height={height}
      loading="lazy"
      decoding="async"
      alt={alt}
    />
  );
}

export function Signature({ message }: { message: Message }) {
  return (
    <div className={styles.signature}>
      <p>
        <strong>{message.authorName}</strong>
        <br />
        {describeMessageDay(message)}
      </p>
      <span>{messageTypeLabels[message.messageType]}</span>
    </div>
  );
}

const SHOWN = 3;

/** A message on the line. The whole card leads to it. */
function Card({ message, href }: { message: Message; href: string }) {
  const { media, body } = message;
  const shown = media.slice(0, SHOWN);
  const more = media.length - shown.length;
  return (
    <article className={styles.card} data-wide={media.length > 1 || undefined}>
      <div className={styles.cloth}>
        <Peg />
        <Peg />
        {shown.length > 0 && (
          <div className={styles.photos}>
            {shown.map((photo) => (
              <Photo
                key={photo.id}
                media={photo}
                sizes={`(min-width: 900px) ${Math.round(540 / shown.length)}px, ${Math.round(90 / shown.length)}vw`}
              />
            ))}
          </div>
        )}
        <p className={styles.words}>
          <Link href={href} className={body ? undefined : styles.wordless}>
            {body || describePhotos(message)}
          </Link>
        </p>
        {more > 0 && (
          <p className={styles.more}>En nog {more === 1 ? '1 foto' : `${more} foto’s`}</p>
        )}
        <Signature message={message} />
      </div>
    </article>
  );
}

const PER_LINE = 3;

/** As many lines as needed, with three messages on each. On a phone every message has its own. */
export function Lines({ messages, base }: { messages: Message[]; base: string }) {
  const lines = Array.from({ length: Math.ceil(messages.length / PER_LINE) }, (_, index) =>
    messages.slice(index * PER_LINE, (index + 1) * PER_LINE),
  );
  return lines.map((line) => (
    <div key={line[0]?.id} className={styles.line}>
      <div className={styles.hung}>
        {line.map((message) => (
          <Card key={message.id} message={message} href={`${base}/${message.id}`} />
        ))}
      </div>
    </div>
  ));
}

/** Blue sky with the sun, and the grass below. */
export function LinePage(props: {
  title: string;
  text?: string | undefined;
  back: { href: string; label: string };
  action?: ReactNode;
  children: ReactNode;
  below?: ReactNode;
}) {
  return (
    <div className={styles.page}>
      <StreetHeader back={props.back} />
      <main className={styles.main}>
        <div className={styles.top}>
          <div>
            <h1>{props.title}</h1>
            {props.text && <p>{props.text}</p>}
          </div>
          {props.action}
        </div>
        {props.children}
      </main>
      {props.below ? (
        <nav className={styles.grass} aria-label="Meer berichten">
          {props.below}
        </nav>
      ) : (
        <div className={styles.grass} />
      )}
    </div>
  );
}
