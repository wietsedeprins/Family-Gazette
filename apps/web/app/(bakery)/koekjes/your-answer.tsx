'use client';

import { AnswerButtons, useAnswer } from '../../cookie-question';

const texts = {
  yes: 'Je zei ja, dus we tellen je mee. Zeg je nu nee, dan wissen we ook wat we al telden.',
  no: 'Je zei nee, dus we tellen je niet mee.',
  none: 'Je koos nog niet. Tot dan tellen we niets.',
} as const;

export function YourAnswer() {
  const answer = useAnswer();
  return (
    <section aria-labelledby="antwoord">
      <h2 id="antwoord">Jouw antwoord</h2>
      <p role="status">{answer && texts[answer]}</p>
      <AnswerButtons />
    </section>
  );
}
