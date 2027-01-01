'use client';

import {
  chatBodyMaxLength,
  type ChatMessage,
  chatProblems,
  describeChatMoment,
  describeProblem,
} from '@fgos/contracts';
import { neighbourIndex } from '@fgos/design';
import { memo, useState } from 'react';
import { deleteChat, editChat } from '../../lib/chat-actions';
import { attempt } from '../../lib/attempt';
import street from '../(street)/street.module.css';
import { Row } from './across';
import styles from './across.module.css';
import { ChatPhoto } from './chat-photo';

interface BubbleProps {
  message: ChatMessage;
  mine: boolean;
  lit: boolean;
  onChanged(message: ChatMessage): void;
  onGone(): void;
  onReport(message: ChatMessage): void;
}

/** One message. Draws again only when something about it changes. */
export const Bubble = memo(function Bubble(props: BubbleProps) {
  const { message, mine, lit, onChanged, onGone, onReport } = props;
  const { id, body, attachment, authorId, authorName, deleted } = message;
  const [mode, setMode] = useState<'menu' | 'edit' | 'delete'>();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const name = mine ? 'Jij' : authorName;

  if (deleted) {
    return (
      <Row mine={mine}>
        <p className={styles.gone}>
          {mine ? 'Jouw bericht is verwijderd.' : `Een bericht van ${authorName} is verwijderd.`}
        </p>
      </Row>
    );
  }

  const open = (next: typeof mode) => {
    setProblem(undefined);
    setDraft(body);
    setMode(next);
  };
  const save = async () => {
    setBusy(true);
    const result = await attempt(editChat(id, { revision: message.revision, body: draft }));
    setBusy(false);
    if (!result.ok) return setProblem(describeProblem(result.status, chatProblems));
    onChanged(result.data);
    setMode(undefined);
  };
  const remove = async () => {
    setBusy(true);
    const result = await attempt(deleteChat(id));
    setBusy(false);
    if (!result.ok && result.status !== 404) {
      return setProblem(describeProblem(result.status, chatProblems));
    }
    onGone();
  };
  const button = (label: string, act: () => void, solid = false) => (
    <button
      type="button"
      className={solid ? styles.small : street.link}
      disabled={busy}
      onClick={act}
    >
      {label}
    </button>
  );

  return (
    <Row neighbour={neighbourIndex(authorId)} lit={lit} mine={mine}>
      <div className={styles.bubble}>
        {attachment && <ChatPhoto media={attachment} alt={`Foto van ${authorName}`} />}
        {mode === 'edit' ? (
          <textarea
            className={styles.edit}
            aria-label="Je bericht aanpassen"
            autoFocus
            rows={2}
            maxLength={chatBodyMaxLength}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        ) : (
          body && <p className={styles.words}>{body}</p>
        )}
        <div className={styles.by}>
          <p>
            <strong>{name}</strong>, {describeChatMoment(message)}
          </p>
          {(message.canEdit || message.canDelete || message.canReport) && (
            <button
              type="button"
              className={styles.more}
              aria-expanded={mode !== undefined}
              aria-label={`Meer over dit bericht van ${mine ? 'jou' : authorName}`}
              onClick={() => open(mode ? undefined : 'menu')}
            >
              <svg viewBox="0 0 44 32" width={44} height={32} aria-hidden="true">
                <path
                  d="M13 16h0M22 16h0M31 16h0"
                  stroke="currentColor"
                  strokeWidth="6"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          )}
        </div>
        {mode && (
          <div className={styles.choices}>
            {mode === 'menu' && (
              <>
                {message.canEdit && button('Aanpassen', () => open('edit'))}
                {message.canDelete && button('Verwijderen', () => open('delete'))}
                {message.canReport &&
                  button('Melden', () => {
                    open(undefined);
                    onReport(message);
                  })}
              </>
            )}
            {mode === 'edit' && (
              <>
                {button('Bewaar', () => void save(), true)}
                {button('Toch niet', () => open(undefined))}
              </>
            )}
            {mode === 'delete' && (
              <>
                {button('Ja, verwijder', () => void remove(), true)}
                {button('Toch niet', () => open(undefined))}
              </>
            )}
          </div>
        )}
        {problem && (
          <p role="alert" className={street.problem}>
            {problem}
          </p>
        )}
      </div>
    </Row>
  );
});
