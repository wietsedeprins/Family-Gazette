import { expect, it } from 'vitest';
import { invitationToken } from './invitation-link';

const token = 'q3Zk-8sYt_0aPq3Zk8sYt0aPq3Zk8sYt0aPq3Zk8sYt';

it.each([
  ['a link', `https://gazette.test/uitnodiging/${token}`],
  ['a link with more behind it', `https://gazette.test/uitnodiging/${token}?utm=mail`],
  [
    'the text of the e-mail',
    `Open je uitnodiging:\n\nhttp://localhost:3000/uitnodiging/${token}\n\nTot dan`,
  ],
  ['only the code', ` ${token} `],
])('finds the invitation in %s', (_name, text) => expect(invitationToken(text)).toBe(token));

it.each(['', 'hallo', 'https://gazette.test/families/nieuw', '../../auth/logout'])(
  'finds none in "%s"',
  (text) => expect(invitationToken(text)).toBeUndefined(),
);
