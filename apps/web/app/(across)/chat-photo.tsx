import type { Media } from '@fgos/contracts';
import { Photo } from '../(line)/line';
import styles from './across.module.css';

/** Opens in full, because a bubble is small. */
export function ChatPhoto({ media, alt }: { media: Media; alt: string }) {
  if (!media.displayUrl) return null;
  return (
    <a className={styles.photo} href={media.displayUrl} target="_blank" rel="noreferrer">
      <Photo media={media} sizes="(min-width: 900px) 480px, 60vw" alt={alt} />
    </a>
  );
}
