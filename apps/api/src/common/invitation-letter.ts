import { type EmailMessage, letter } from '@fgos/integrations';

/** What every invitation has in common. */
export const invitationLetter = (
  invitation: Omit<Parameters<typeof letter>[0], 'action'>,
): EmailMessage => letter({ ...invitation, action: 'Open je uitnodiging' });
