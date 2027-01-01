'use client';

import {
  chatBodyMaxLength,
  type ChatFeed,
  chatProblems,
  checkPhoto,
  type ContentLimits,
  describeProblem,
  type Media,
  uploadPhoto,
} from '@fgos/contracts';
import { type ChangeEvent, type FormEvent, type KeyboardEvent, useRef, useState } from 'react';
import { checkUpload, completeUpload, requestUpload } from '../../lib/content-actions';
import { sendFile } from '../../lib/send-file';
import street from '../(street)/street.module.css';
import styles from './across.module.css';

interface Chosen {
  preview: string;
  abort: AbortController;
  media?: Media;
  progress: number;
}

export function ChatComposer({ feed, limits }: { feed: ChatFeed; limits: ContentLimits }) {
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<Chosen>();
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string>();
  const form = useRef<HTMLFormElement>(null);
  const empty = body.trim() === '' && !photo;
  const waiting = photo !== undefined && !photo.media;

  function drop() {
    photo?.abort.abort();
    if (photo) URL.revokeObjectURL(photo.preview);
    setPhoto(undefined);
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    drop();
    const check = checkPhoto(file, limits);
    setProblem(check.ok ? undefined : check.problem);
    if (!check.ok) return;
    const abort = new AbortController();
    setPhoto({ preview: URL.createObjectURL(file), abort, progress: 0 });
    const change = (changes: Partial<Chosen>) =>
      setPhoto((now) => (now?.abort === abort ? { ...now, ...changes } : now));
    const result = await uploadPhoto(check.upload, {
      request: (upload) => requestUpload(feed.getState().room.familyId, upload),
      send: (intent) => sendFile(intent, file, (progress) => change({ progress }), abort.signal),
      complete: completeUpload,
      check: checkUpload,
    }).catch(() => undefined);
    if (abort.signal.aborted) return;
    if (result?.ok) return change({ media: result.media });
    setPhoto(undefined);
    setProblem(result?.problem ?? 'Dat lukte niet. Probeer het opnieuw.');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (empty || waiting || sending) return;
    setSending(true);
    const result = await feed.send(body.trim(), photo?.media?.id);
    setSending(false);
    setProblem(result.ok ? undefined : describeProblem(result.status, chatProblems));
    if (!result.ok) return;
    setBody('');
    drop();
  }

  /** With a keyboard, Enter sends. On a phone it starts a new line. */
  function onKey(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    if (!window.matchMedia('(pointer: fine)').matches) return;
    event.preventDefault();
    form.current?.requestSubmit();
  }

  return (
    <form ref={form} className={styles.composer} onSubmit={(event) => void submit(event)}>
      {problem && (
        <p role="alert" className={street.problem}>
          {problem}
        </p>
      )}
      {photo && (
        <div className={styles.chosen}>
          {/* A browser that cannot show HEIC leaves this empty until the photo is converted. */}
          <img
            key={photo.media?.id}
            src={photo.media?.thumbnailUrl ?? photo.preview}
            alt="De foto bij je bericht"
            onError={({ currentTarget }) => (currentTarget.style.visibility = 'hidden')}
          />
          <p role="status">
            {photo.media
              ? 'Klaar om mee te sturen'
              : photo.progress < 1
                ? 'De foto is onderweg'
                : 'Bijna klaar'}
          </p>
          <button type="button" className={street.link} onClick={drop}>
            Haal weg
          </button>
        </div>
      )}
      <div className={styles.bar}>
        <label className={styles.camera}>
          <span className={styles.unseen}>Kies een foto</span>
          <svg viewBox="0 0 40 32" width={32} height={26} aria-hidden="true">
            <path
              d="M4 8h8l4-6h10l4 6h6a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z"
              fill="currentColor"
            />
            <circle cx="20" cy="18" r="7.5" fill="#FFF" />
            <circle cx="20" cy="18" r="4" fill="currentColor" />
          </svg>
          <input
            type="file"
            accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif"
            onChange={(event) => void choose(event)}
          />
        </label>
        <textarea
          aria-label="Je bericht"
          placeholder="Zeg iets"
          rows={1}
          maxLength={chatBodyMaxLength}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={onKey}
        />
        <button type="submit" disabled={empty || waiting || sending}>
          <span className={styles.wide}>Roep het over</span>
          <span className={styles.narrow}>Stuur</span>
        </button>
      </div>
    </form>
  );
}
