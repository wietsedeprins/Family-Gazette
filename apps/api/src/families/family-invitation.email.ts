import type { FamilyRole } from '@fgos/domain';
import type { EmailMessage } from '@fgos/integrations';

const roleTexts: Record<FamilyRole, string> = {
  family_admin: 'Je beheert de krant mee.',
  editor: 'Je stelt de krant mee samen.',
  contributor: 'Je schrijft mee aan de krant.',
  reader: 'Je leest de krant mee.',
};

const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escape = (text: string) => text.replace(/[&<>"']/g, (sign) => entities[sign] ?? sign);

/** Names are typed by people, so they never reach the HTML or the subject as they are. */
export function invitationEmail(invitation: {
  to: string;
  inviterName: string;
  familyName: string;
  role: FamilyRole;
  link: string;
}): EmailMessage {
  const { to, role, link } = invitation;
  const inviter = invitation.inviterName.replace(/\s+/g, ' ');
  const family = invitation.familyName.replace(/\s+/g, ' ');
  const intro = `${inviter} nodigt je uit bij ${family}. ${roleTexts[role]}`;
  const closing =
    'De link werkt 7 dagen en één keer. Ken je deze familie niet? Dan hoef je niets te doen.';
  return {
    to,
    subject: `${inviter} nodigt je uit bij ${family}`,
    text: `Dag,\n\n${intro}\n\nOpen je uitnodiging:\n${link}\n\n${closing}\n\nFamily Gazette\n`,
    html: `<!doctype html>
<html lang="nl">
<body style="margin:0;padding:24px;background:#F7B38D;color:#17355F;font:18px/1.5 'Nunito Sans',Arial,sans-serif">
<div style="max-width:520px;margin:0 auto;background:#FFF;border-top:12px solid #C4262A;padding:28px">
<h1 style="margin:0 0 16px;font:bold 32px/1.1 Georgia,serif">Kom je in onze straat schrijven?</h1>
<p>${escape(intro)}</p>
<p style="margin:28px 0"><a href="${escape(link)}" style="display:inline-block;background:#C4262A;color:#FFF;padding:16px 26px;border-radius:12px;font-weight:bold;text-decoration:none">Open je uitnodiging</a></p>
<p style="font-size:16px">${closing}</p>
</div>
</body>
</html>`,
  };
}
