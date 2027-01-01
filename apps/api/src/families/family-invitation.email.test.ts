import { expect, it } from 'vitest';
import { invitationEmail } from './family-invitation.email.js';

const invitation = {
  to: 'sofie@voorbeeld.be',
  inviterName: 'Lotte',
  familyName: 'Familie Peeters',
  role: 'contributor',
  link: 'http://localhost:3000/uitnodiging/abc',
} as const;

it('says who invites, to what, and carries the link twice', () => {
  const { subject, text, html } = invitationEmail(invitation);
  expect(subject).toBe('Lotte nodigt je uit bij Familie Peeters');
  expect(text).toContain('Je schrijft mee aan de krant.');
  expect(text).toContain(invitation.link);
  expect(html).toContain(`href="${invitation.link}"`);
});

it('keeps markup and line breaks in a name harmless', () => {
  const familyName = '<a href="https://kwaad.be">Klik</a>\r\nBcc: iedereen@voorbeeld.be';
  const { subject, html } = invitationEmail({ ...invitation, familyName });
  expect(subject).not.toMatch(/[\r\n]/);
  expect(html).not.toContain('<a href="https://kwaad.be">');
});
