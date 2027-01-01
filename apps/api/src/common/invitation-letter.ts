import type { EmailMessage } from '@fgos/integrations';

const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escape = (text: string) => text.replace(/[&<>"']/g, (sign) => entities[sign] ?? sign);

/** Names are typed by people, so they never reach the HTML or the subject as they are. */
export const oneLine = (text: string) => text.replace(/\s+/g, ' ');

/** The one layout of every invitation: a letter with a single button. */
export function invitationLetter(letter: {
  to: string;
  subject: string;
  heading: string;
  intro: string;
  link: string;
  closing: string;
}): EmailMessage {
  const { to, heading, link } = letter;
  const [subject, intro, closing] = [letter.subject, letter.intro, letter.closing].map(oneLine) as [
    string,
    string,
    string,
  ];
  return {
    to,
    subject,
    text: `Dag,\n\n${intro}\n\nOpen je uitnodiging:\n${link}\n\n${closing}\n\nFamily Gazette\n`,
    html: `<!doctype html>
<html lang="nl">
<body style="margin:0;padding:24px;background:#F7B38D;color:#17355F;font:18px/1.5 'Nunito Sans',Arial,sans-serif">
<div style="max-width:520px;margin:0 auto;background:#FFF;border-top:12px solid #C4262A;padding:28px">
<h1 style="margin:0 0 16px;font:bold 32px/1.1 Georgia,serif">${escape(heading)}</h1>
<p>${escape(intro)}</p>
<p style="margin:28px 0"><a href="${escape(link)}" style="display:inline-block;background:#C4262A;color:#FFF;padding:16px 26px;border-radius:12px;font-weight:bold;text-decoration:none">Open je uitnodiging</a></p>
<p style="font-size:16px">${escape(closing)}</p>
</div>
</body>
</html>`,
  };
}
