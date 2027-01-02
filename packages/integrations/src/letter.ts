import type { EmailMessage } from './email.js';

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

/** What something is, and what there is to say about it. */
export type Fact = readonly [term: string, value: string];

/** The one layout of all our mail: a letter with a single button. */
export function letter(content: {
  to: string;
  subject: string;
  heading: string;
  intro: string;
  /** Between the intro and the button, each on its own line. */
  facts?: readonly Fact[];
  /** What the button says. */
  action: string;
  link: string;
  closing: string;
}): EmailMessage {
  const { to, heading, action, link } = content;
  const [subject, intro, closing] = [content.subject, content.intro, content.closing].map(
    oneLine,
  ) as [string, string, string];
  const facts = (content.facts ?? []).map(([term, value]) => [term, oneLine(value)] as const);
  const list = facts.map(([term, value]) => `${term}: ${value}\n`).join('');
  return {
    to,
    subject,
    text: `Dag,\n\n${intro}\n\n${list && `${list}\n`}${action}:\n${link}\n\n${closing}\n\nFamily Gazette\n`,
    html: `<!doctype html>
<html lang="nl">
<body style="margin:0;padding:24px;background:#F7B38D;color:#17355F;font:18px/1.5 'Nunito Sans',Arial,sans-serif">
<div style="max-width:520px;margin:0 auto;background:#FFF;border-top:12px solid #C4262A;padding:28px">
<h1 style="margin:0 0 16px;font:bold 32px/1.1 Georgia,serif">${escape(heading)}</h1>
<p>${escape(intro)}</p>
${facts.map(([term, value]) => `<p style="margin:0 0 8px"><strong>${escape(term)}</strong><br>${escape(value)}</p>\n`).join('')}<p style="margin:28px 0"><a href="${escape(link)}" style="display:inline-block;background:#C4262A;color:#FFF;padding:16px 26px;border-radius:12px;font-weight:bold;text-decoration:none">${escape(action)}</a></p>
<p style="font-size:16px">${escape(closing)}</p>
</div>
</body>
</html>`,
  };
}

/** A question from the contact page, for ourselves. Answering the mail answers who asked it. */
export function question(asked: {
  to: string;
  topic: string;
  name: string;
  email: string;
  message: string;
}): EmailMessage {
  const { to, topic, email, message } = asked;
  const name = oneLine(asked.name);
  return {
    to,
    replyTo: email,
    subject: `Vraag via de website: ${topic}`,
    text: `${name} (${email}) schreef:\n\n${message}\n`,
    html: `<!doctype html>
<html lang="nl">
<body style="margin:0;padding:24px;color:#17355F;font:18px/1.5 'Nunito Sans',Arial,sans-serif">
<p><strong>${escape(name)}</strong> (${escape(email)}) schreef:</p>
<p style="white-space:pre-wrap">${escape(message)}</p>
</body>
</html>`,
  };
}
