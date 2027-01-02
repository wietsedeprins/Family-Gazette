import { expect, it } from 'vitest';
import { checkContactForm } from './index.js';

const filled = {
  topic: 'gazette',
  name: ' Lotte ',
  email: 'lotte@voorbeeld.be',
  message: 'Wanneer valt de krant in de bus?',
};

it('takes a question, and says per field what is missing', () => {
  expect(checkContactForm(filled)).toEqual({ ok: true, data: { ...filled, name: 'Lotte' } });
  const empty = checkContactForm({ name: '', email: 'lotte', message: 'Dag' });
  expect(!empty.ok && Object.keys(empty.errors).sort()).toEqual([
    'email',
    'message',
    'name',
    'topic',
  ]);
});
