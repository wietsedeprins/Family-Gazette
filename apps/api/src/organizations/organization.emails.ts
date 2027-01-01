import type { EmailMessage } from '@fgos/integrations';
import { invitationLetter } from '../common/invitation-letter.js';

const closing = (stranger: string) =>
  `De link werkt 7 dagen en één keer. ${stranger} Dan hoef je niets te doen.`;

export const linkInvitationEmail = (invitation: {
  to: string;
  inviterName: string;
  organizationName: string;
  residentName: string;
  link: string;
}): EmailMessage => {
  const { to, inviterName, organizationName, residentName, link } = invitation;
  return invitationLetter({
    to,
    subject: `${organizationName} vraagt of jullie schrijven voor ${residentName}`,
    heading: 'Brengen jullie licht achter het raam?',
    intro:
      `${inviterName} van ${organizationName} vraagt of jouw familie een krant wil maken voor ` +
      `${residentName}. Je beslist zelf of het huis die mag afdrukken, en stoppen kan altijd.`,
    link,
    closing: closing(`Ken je ${residentName} niet?`),
  });
};

export const staffInvitationEmail = (invitation: {
  to: string;
  inviterName: string;
  organizationName: string;
  siteNames: string[];
  link: string;
}): EmailMessage => {
  const { to, inviterName, organizationName, siteNames, link } = invitation;
  const where = siteNames.length > 0 ? ` voor ${siteNames.join(', ')}` : '';
  return invitationLetter({
    to,
    subject: `${inviterName} nodigt je uit bij ${organizationName}`,
    heading: 'Kom je mee aan de balie?',
    intro: `${inviterName} geeft je toegang tot Family Gazette bij ${organizationName}${where}.`,
    link,
    closing: closing('Werk je hier niet?'),
  });
};
