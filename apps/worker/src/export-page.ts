const INK = '#17355F';

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
const day = new Intl.DateTimeFormat('nl-BE', { dateStyle: 'long', timeZone: 'Europe/Brussels' });

interface ExportPage {
  profile: { displayName: string; email: string };
  madeAt: Date;
  families: { name: string }[];
  messages: {
    family: string;
    body: string;
    createdAt: Date;
    photos: { id: string; caption: string | null }[];
  }[];
  chatMessages: { family: string; body: string | null; createdAt: Date; photo: string | null }[];
  /** Where the photo with this id is in the ZIP. */
  photoFiles: ReadonlyMap<string, string>;
  gazettes: { file: string; yearbook: boolean; periodStart: Date; periodEnd: Date }[];
}

/**
 * The page to read everything without us and without internet. It asks nothing of any server and
 * runs no script, so it still opens in twenty years.
 */
export function exportPageHtml(page: ExportPage): string {
  const { profile, madeAt, families, messages, chatMessages, photoFiles, gazettes } = page;
  const photo = (id: string, caption = '') => {
    const file = photoFiles.get(id);
    if (!file) return '';
    const text = escape(caption);
    return `<figure><a href="${escape(file)}"><img src="${escape(file)}" alt="${text || 'Foto'}" loading="lazy"></a>${text && `<figcaption>${text}</figcaption>`}</figure>`;
  };
  const shown = new Set([
    ...messages.flatMap(({ photos }) => photos.map(({ id }) => id)),
    ...chatMessages.map((m) => m.photo),
  ]);
  const loose = [...photoFiles.keys()].filter((id) => !shown.has(id));
  const entry = (family: string, when: Date, body: string, photos: string) =>
    `<article><p class="when">${day.format(when)}, ${escape(family)}</p>${body && `<p class="text">${escape(body)}</p>`}${photos}</article>`;
  const sections = [
    [
      'Kranten',
      gazettes
        .map(({ file, yearbook, periodStart, periodEnd }) => {
          const name = `${yearbook ? 'Jaarboek' : 'Krant'}, ${day.formatRange(periodStart, periodEnd)}`;
          return `<p><a href="${escape(file)}">${name}</a></p>`;
        })
        .join(''),
    ],
    [
      'Je berichten',
      messages
        .map(({ family, body, createdAt, photos }) =>
          entry(
            family,
            createdAt,
            body,
            photos.map(({ id, caption }) => photo(id, caption ?? '')).join(''),
          ),
        )
        .join(''),
    ],
    [
      'Wat je in de chat schreef',
      chatMessages
        .map(({ family, body, createdAt, photo: id }) =>
          entry(family, createdAt, body ?? '', id ? photo(id) : ''),
        )
        .join(''),
    ],
    ['Andere foto’s', loose.map((id) => photo(id)).join('')],
  ] as const;
  const full = sections.filter(([, body]) => body !== '');
  return `<!doctype html>
<html lang="nl-BE"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'">
<title>${escape(`Alles van ${profile.displayName}`)}</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#FBD08F;color:${INK};font:18px/1.55 'Nunito Sans',system-ui,sans-serif;overflow-wrap:anywhere}
header{padding:40px 20px;background:#0F2545;color:#FFF}
header>*,main{max-width:760px;margin:0 auto}
h1,h2{font-family:Caprasimo,Georgia,serif;line-height:1.1}
h1{margin-bottom:14px;font-size:clamp(38px,8vw,64px)}
h2{margin:40px 0 14px;font-size:30px}
main{padding:0 20px 60px}
a{color:inherit;font-weight:800}
article{margin:0 0 12px;padding:16px 20px;background:#FFF}
p{margin:0 0 8px}
.when{font-weight:800}
.text{white-space:pre-wrap}
figure{display:inline-block;max-width:100%;margin:8px 12px 8px 0;vertical-align:top}
img{display:block;max-width:100%;width:320px;height:auto}
</style></head><body>
<header><h1>${escape(`Alles van ${profile.displayName}`)}</h1>
<p>Opgehaald bij Family Gazette op ${day.format(madeAt)}, voor ${escape(profile.email)}.</p></header>
<main>
${families.length > 0 ? `<p style="margin-top:28px">Je hoort bij ${escape(new Intl.ListFormat('nl').format(families.map(({ name }) => name)))}.</p>` : ''}
${full.map(([title, body]) => `<section><h2>${title}</h2>${body}</section>`).join('\n') || '<p style="margin-top:28px">Je schreef en stuurde nog niets in.</p>'}
<p style="margin-top:40px">Alles over je account, zoals betalingen en uitnodigingen, staat in <a href="gegevens.json">gegevens.json</a>. Berichten van anderen zitten hier niet bij, want die zijn van hen. In de kranten staan ze wel.</p>
</main></body></html>
`;
}
