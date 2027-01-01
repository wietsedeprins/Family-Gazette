import { expect, it } from 'vitest';
import { readInvitation } from './invitation-link';

const token = 'q3Zk-8sYt_0aPq3Zk8sYt0aPq3Zk8sYt0aPq3Zk8sYt';

it.each([
  ['a link', `https://gazette.test/uitnodiging/${token}`, 'familie'],
  ['a link with more behind it', `https://gazette.test/uitnodiging/${token}?utm=mail`, 'familie'],
  [
    'the text of the e-mail',
    `Open je uitnodiging:\n\nhttp://localhost:3000/uitnodiging/${token}\n\nTot dan`,
    'familie',
  ],
  ['only the code', ` ${token} `, 'familie'],
  ['a link about a resident', `https://gazette.test/uitnodiging/bewoner/${token}`, 'bewoner'],
  ['a link for a colleague', `https://gazette.test/uitnodiging/team/${token}?x=1`, 'team'],
])('finds the invitation in %s', (_name, text, kind) =>
  expect(readInvitation(text)).toEqual({ kind, token }),
);

it.each([
  '',
  'hallo',
  'https://gazette.test/families/nieuw',
  'https://gazette.test/uitnodiging/bewoner/',
  '../../auth/logout',
])('finds none in "%s"', (text) => expect(readInvitation(text)).toBeUndefined());
