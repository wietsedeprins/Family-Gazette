'use client';

import {
  checkPhoto,
  type ContentLimits,
  type Media,
  type Message,
  messageTypeOptions,
  photosBroken,
  photosBusy,
  type PhotoSteps,
  type UploadIntent,
  uploadPhoto,
} from '@fgos/contracts';
import { type ChangeEvent, useActionState, useEffect, useRef, useState } from 'react';
import { checkUpload, completeUpload, requestUpload } from '../../lib/content-actions';
import type { FormAction } from '../../lib/form-state';
import street from '../(street)/street.module.css';
import styles from './line.module.css';

interface Photo {
  key: string;
  /** Absent for a photo that was already in the message. */
  file?: File;
  preview: string | undefined;
  media?: Media;
  /** From 0 to 1; 1 means that it arrived and is being made ready. */
  progress: number;
  problem?: string;
}

/** `fetch` cannot tell how far an upload is. */
function sendFile(
  { uploadUrl, headers }: UploadIntent,
  file: File,
  onProgress: (progress: number) => void,
  signal: AbortSignal,
): Promise<boolean> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open('PUT', uploadUrl);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.upload.onprogress = ({ loaded, total }) => onProgress(loaded / total);
    request.onloadend = () => resolve(request.status === 200);
    signal.addEventListener('abort', () => request.abort());
    request.send(file);
  });
}

const AT_ONCE = 3;

export function Composer(props: {
  action: FormAction;
  familyId: string;
  limits: ContentLimits;
  message?: Message;
}) {
  const { action, familyId, limits, message } = props;
  const [state, send, pending] = useActionState(action, { errors: {}, values: {} });
  const [body, setBody] = useState(message?.body ?? '');
  const [type, setType] = useState(message?.messageType ?? 'family_update');
  const [photos, setPhotos] = useState<Photo[]>(
    () =>
      message?.media.map((media) => ({
        key: media.id,
        media,
        preview: media.thumbnailUrl ?? undefined,
        progress: 1,
      })) ?? [],
  );
  const [problem, setProblem] = useState<string>();
  const uploads = useRef(new Map<string, AbortController>());
  const lanes = useRef<Promise<void>[]>(Array.from({ length: AT_ONCE }, () => Promise.resolve()));
  const nextLane = useRef(0);

  useEffect(() => {
    const running = uploads.current;
    return () => running.forEach((upload) => upload.abort());
  }, []);

  const change = (key: string, changes: Partial<Photo>) =>
    setPhotos((all) => all.map((photo) => (photo.key === key ? { ...photo, ...changes } : photo)));

  async function upload(key: string, file: File) {
    const check = checkPhoto(file, limits);
    if (!check.ok) return change(key, { problem: check.problem });
    const abort = new AbortController();
    uploads.current.set(key, abort);
    const steps: PhotoSteps = {
      request: (photo) => requestUpload(familyId, photo),
      send: (intent) =>
        sendFile(intent, file, (progress) => change(key, { progress }), abort.signal),
      complete: completeUpload,
      check: checkUpload,
    };
    // Calling the server fails outright when the connection is gone.
    const result = await uploadPhoto(check.upload, steps).catch(() => undefined);
    uploads.current.delete(key);
    if (result?.ok) change(key, { media: result.media });
    else change(key, { problem: result?.problem ?? 'Dat lukte niet. Probeer het opnieuw.' });
  }

  /** A few at a time, so that a slow connection finishes some photos before starting others. */
  function start(key: string, file: File) {
    const lane = nextLane.current++ % AT_ONCE;
    lanes.current[lane] = (lanes.current[lane] ?? Promise.resolve()).then(() => upload(key, file));
  }

  function add(event: ChangeEvent<HTMLInputElement>) {
    const chosen = [...(event.target.files ?? [])];
    event.target.value = '';
    const room = limits.imagesPerMessage - photos.length;
    setProblem(
      chosen.length > room
        ? `Aan één bericht hangen hoogstens ${limits.imagesPerMessage} foto’s.`
        : undefined,
    );
    const added = chosen.slice(0, Math.max(0, room)).map((file) => ({
      key: crypto.randomUUID(),
      file,
      preview: URL.createObjectURL(file),
      progress: 0,
    }));
    setPhotos((all) => [...all, ...added]);
    for (const { key, file } of added) start(key, file);
  }

  function retry({ key, file }: Photo) {
    if (!file) return;
    setPhotos((all) =>
      all.map((photo) =>
        photo.key === key ? { key, file, preview: photo.preview, progress: 0 } : photo,
      ),
    );
    start(key, file);
  }

  function remove({ key, file, preview }: Photo) {
    uploads.current.get(key)?.abort();
    if (file && preview) URL.revokeObjectURL(preview);
    setPhotos((all) => all.filter((photo) => photo.key !== key));
  }

  const broken = photos.some((photo) => photo.problem);
  const busy = photos.some((photo) => !photo.media && !photo.problem);
  const hold = broken ? photosBroken : busy ? photosBusy : undefined;
  const onLine = message !== undefined && message.status !== 'draft';
  const shownProblem = problem ?? state.problem;

  return (
    <form action={send}>
      <div className={styles.line} data-solo>
        {photos.length > 0 && (
          <ul className={styles.prints} aria-label="Foto’s bij je bericht">
            {photos.map((photo, index) => (
              <li key={photo.key} className={styles.print}>
                <img className={styles.peg} src="/drawings/peg.svg" width={13} height={36} alt="" />
                <div className={styles.picture}>
                  {photo.preview && (
                    // A browser that cannot show HEIC leaves the frame empty until it is converted.
                    <img
                      key={photo.media?.id}
                      src={photo.media?.thumbnailUrl ?? photo.preview}
                      alt=""
                      onError={({ currentTarget }) => (currentTarget.hidden = true)}
                    />
                  )}
                  {!photo.media && !photo.problem && (
                    <div className={styles.progress}>
                      <label htmlFor={`progress-${photo.key}`}>
                        {photo.progress < 1
                          ? `Bezig, ${Math.round(photo.progress * 100)}%`
                          : 'Bijna klaar'}
                      </label>
                      <progress id={`progress-${photo.key}`} value={photo.progress} />
                    </div>
                  )}
                </div>
                {photo.problem && (
                  <p role="alert" className={styles.wrong}>
                    {photo.problem}
                  </p>
                )}
                {photo.problem && photo.file && (
                  <button type="button" className={street.link} onClick={() => retry(photo)}>
                    Opnieuw
                  </button>
                )}
                <button
                  type="button"
                  className={styles.remove}
                  onClick={() => remove(photo)}
                  aria-label={`Haal foto ${index + 1} weg`}
                >
                  <svg viewBox="0 0 32 32" aria-hidden="true">
                    <circle cx="16" cy="16" r="16" fill="#FFF" />
                    <circle cx="16" cy="16" r="13" fill="#17355F" />
                    <path d="M11 11l10 10M21 11L11 21" stroke="#FFF" strokeWidth="3.5" />
                  </svg>
                </button>
                {photo.media && <input type="hidden" name="mediaIds" value={photo.media.id} />}
              </li>
            ))}
          </ul>
        )}
        <div className={styles.adding}>
          {photos.length < limits.imagesPerMessage && (
            <label className={styles.add}>
              {photos.length > 0 ? 'Foto erbij' : 'Kies foto’s'}
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif"
                onChange={add}
              />
            </label>
          )}
          <span>
            {photos.length} van {limits.imagesPerMessage} foto’s
          </span>
        </div>
      </div>
      <div className={styles.note}>
        <div className={styles.noteInner}>
          {shownProblem && (
            <p role="alert" className={street.problem}>
              {shownProblem}
            </p>
          )}
          <div>
            <label htmlFor="body" className={styles.label}>
              Je bericht
            </label>
            <textarea
              id="body"
              name="body"
              rows={6}
              maxLength={5000}
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          </div>
          <fieldset className={styles.types}>
            <legend className={styles.label}>Wat voor bericht is het?</legend>
            {messageTypeOptions.map(({ value, label }) => (
              <label key={value}>
                <input
                  type="radio"
                  name="messageType"
                  value={value}
                  checked={value === type}
                  onChange={() => setType(value)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <div className={styles.buttons}>
            <button
              type="submit"
              name="doen"
              value="ophangen"
              className={street.button}
              disabled={pending || hold !== undefined}
            >
              {pending ? 'Onderweg…' : onLine ? 'Bewaar dit bericht' : 'Hang het aan de lijn'}
            </button>
            {!onLine && (
              <button
                type="submit"
                name="doen"
                value="klad"
                className={street.link}
                disabled={pending || hold !== undefined}
              >
                Bewaar als klad
              </button>
            )}
          </div>
          <p role="status" className={styles.hold}>
            {hold}
          </p>
        </div>
      </div>
    </form>
  );
}
