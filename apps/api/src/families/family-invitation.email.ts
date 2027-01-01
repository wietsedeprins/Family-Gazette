import type { FamilyRole } from '@fgos/domain';
import type { EmailMessage } from '@fgos/integrations';
import { invitationLetter } from '../common/invitation-letter.js';

const roleTexts: Record<FamilyRole, string> = {
  family_admin: 'Je beheert de krant mee.',
  editor: 'Je stelt de krant mee samen.',
  contributor: 'Je schrijft mee aan de krant.',
  reader: 'Je leest de krant mee.',
};

export function invitationEmail(invitation: {
  to: string;
  inviterName: string;
  familyName: string;
  role: FamilyRole;
  link: string;
}): EmailMessage {
  const { to, role, link, inviterName, familyName } = invitation;
  return invitationLetter({
    to,
    subject: `${inviterName} nodigt je uit bij ${familyName}`,
    heading: 'Kom je in onze straat schrijven?',
    intro: `${inviterName} nodigt je uit bij ${familyName}. ${roleTexts[role]}`,
    link,
    closing:
      'De link werkt 7 dagen en één keer. Ken je deze familie niet? Dan hoef je niets te doen.',
  });
}
