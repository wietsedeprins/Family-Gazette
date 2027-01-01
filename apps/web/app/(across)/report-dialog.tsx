'use client';

import {
  type ChatMessage,
  chatProblems,
  chatReportNoteMaxLength,
  type ChatReportReason,
  chatReportReasonOptions,
  describeChatMoment,
  describeProblem,
  reportReachesNobody,
  reportThanks,
} from '@fgos/contracts';
import { neighbourIndex } from '@fgos/design';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { attempt } from '../../lib/attempt';
import { reportChat } from '../../lib/chat-actions';
import street from '../(street)/street.module.css';
import { Row } from './across';
import styles from './across.module.css';

export function ReportDialog(props: { message: ChatMessage; familyName: string; onClose(): void }) {
  const { message, familyName, onClose } = props;
  const [reason, setReason] = useState<ChatReportReason>('hurtful');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [answer, setAnswer] = useState<string>();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const shown = dialog.current;
    shown?.showModal();
    return () => shown?.close();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const result = await attempt(reportChat(message.id, { reason, note }));
    setBusy(false);
    if (!result.ok) return setProblem(describeProblem(result.status, chatProblems));
    setAnswer(result.data.reachesAdmin ? reportThanks : reportReachesNobody);
  }

  return (
    <dialog
      ref={dialog}
      className={styles.report}
      aria-labelledby="melden"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <ul className={styles.about}>
        <Row neighbour={neighbourIndex(message.authorId)}>
          <div className={styles.bubble}>
            <p className={styles.words}>{message.body || 'Een foto'}</p>
            <p className={styles.by}>
              <span>
                <strong>{message.authorName}</strong>, {describeChatMoment(message)}
              </span>
            </p>
          </div>
        </Row>
      </ul>
      <form className={styles.sheet} onSubmit={(event) => void submit(event)}>
        <h2 id="melden">{answer ? 'Gemeld' : 'Bericht melden'}</h2>
        {answer ? (
          <>
            <p role="status">{answer}</p>
            <button type="button" className={street.button} onClick={onClose}>
              Terug naar de chat
            </button>
          </>
        ) : (
          <>
            <p>
              Enkel de beheerder van {familyName} krijgt dit te zien. {message.authorName} weet niet
              dat jij het meldt.
            </p>
            <fieldset>
              <legend>Wat is er mis?</legend>
              {chatReportReasonOptions.map(({ value, label }) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="reason"
                    checked={value === reason}
                    onChange={() => setReason(value)}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            <label className={styles.remark}>
              Wil je er iets bij zeggen? Dat hoeft niet.
              <textarea
                rows={2}
                maxLength={chatReportNoteMaxLength}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
            {problem && (
              <p role="alert" className={street.problem}>
                {problem}
              </p>
            )}
            <button type="submit" className={street.button} disabled={busy}>
              {busy ? 'Onderweg…' : 'Meld het bericht'}
            </button>
            <button type="button" className={street.link} onClick={onClose}>
              Toch niet
            </button>
          </>
        )}
      </form>
    </dialog>
  );
}
