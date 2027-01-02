'use client';

import { cookieQuestion } from '@fgos/contracts';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { giveAnswer, onAnswer, readAnswer, startCounting } from '../lib/visits';
import styles from './cookie-question.module.css';

export const useAnswer = () => useSyncExternalStore(onAnswer, readAnswer, () => undefined);

/** Two buttons of the same size, because saying no is as easy as saying yes. */
export function AnswerButtons() {
  const [failed, setFailed] = useState(false);
  const answer = async (value: 'yes' | 'no') => setFailed(!(await giveAnswer(value)));
  return (
    <>
      <div className={styles.buttons}>
        <button type="button" onClick={() => void answer('yes')}>
          {cookieQuestion.yes}
        </button>
        <button type="button" onClick={() => void answer('no')}>
          {cookieQuestion.no}
        </button>
      </div>
      {failed && <p role="alert">Je antwoord kwam niet aan. Probeer het nog eens.</p>}
    </>
  );
}

/** Asks once, and counts pages after a yes. Without an answer nothing is counted. */
export function CookieQuestion() {
  const path = usePathname();
  const answer = useAnswer();
  const counting = useRef<ReturnType<typeof startCounting>>(undefined);

  useEffect(() => {
    if (answer !== 'yes') return;
    const running = startCounting();
    counting.current = running;
    return () => {
      running.stop();
      counting.current = undefined;
    };
  }, [answer]);
  useEffect(() => counting.current?.visit(path), [answer, path]);

  // The page about cookies has the same question in its text.
  if (answer !== 'none' || path === '/koekjes') return null;
  return (
    <section className={styles.question} aria-labelledby="koekje">
      <img src="/drawings/cookie-tin.svg" width={196} height={214} alt="" />
      <div>
        <h2 id="koekje">{cookieQuestion.title}</h2>
        <p>{cookieQuestion.text}</p>
        <AnswerButtons />
        <Link href="/koekjes">{cookieQuestion.more}</Link>
      </div>
    </section>
  );
}
