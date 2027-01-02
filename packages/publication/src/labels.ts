import type { ContentMessage } from './content.js';

interface Labels {
  for: (name: string) => string;
  from: (name: string) => string;
  yearbook: string;
  contents: string;
  notes: string;
  darkroom: { title: string; from: (name: string) => string };
  birthdays: {
    /** Without months when they are spread over more than two. */
    title: (months: readonly string[]) => string;
    from: (count: number, name: string) => string;
    /** Whether it was before the gazette came. Without an age nobody told the year. */
    turns: (name: string, age: number | null, isOver: boolean) => string;
    /** Behind the day, when it is the birthday of who reads it. */
    you: string;
  };
  belfry: {
    title: string;
    closes: string;
    /** Above the lines to write on, for who has no phone to answer with. */
    question: string;
    text: string;
  };
  colophon: {
    title: string;
    mat: string;
    ring: string;
    /** `isNext` when a way to reach us stands before it. */
    mail: (email: string, isNext: boolean) => string;
    write: (isNext: boolean) => string;
    /** As long as we have no address of our own to print. */
    ask: string;
    publisher: string;
    makers: string;
    writtenBy: string;
    madeFor: string;
    /** At the end of a list of names that got too long. */
    others: (count: number) => string;
    privacy: { title: string; text: string };
  };
  topics: Record<ContentMessage['messageType'], string>;
  /** On the sheet with the address. */
  ticket: {
    oneWay: string;
    to: (name: string) => string;
    order: (number: number) => string;
    pages: (count: number) => string;
    class: string;
    copies: (count: number) => string;
  };
}

const labels: Record<'nl' | 'fr' | 'de' | 'en', Labels> = {
  nl: {
    for: (name) => `Voor ${name}`,
    from: (name) => `Van ${name}`,
    yearbook: 'Jaarboek',
    contents: 'Wat ligt er in het rek?',
    notes: 'Plaats voor jouw woorden',
    darkroom: {
      title: 'Vers ontwikkeld',
      from: (name) => `Uit de donkere kamer van ${name}`,
    },
    birthdays: {
      title: (months) => (months.length ? `Taart in ${months.join(' en ')}` : 'Taart op tafel'),
      from: (count, name) =>
        count === 1 ? `Feest bij ${name}` : `${count} keer feest bij ${name}`,
      turns: (name, age, isOver) =>
        age === null
          ? `${name} ${isOver ? 'was' : 'is'} jarig`
          : `${name} ${isOver ? 'werd' : 'wordt'} ${age}`,
      you: 'Dat ben jij!',
    },
    belfry: {
      title: 'Luister wat eraan komt',
      closes: 'De volgende krant sluit',
      question: 'Zelf nieuws?',
      text: 'Schrijf het hier op. Wie op bezoek komt, hangt het voor je aan de waslijn.',
    },
    colophon: {
      title: 'Wie woont er achter deze krant?',
      mat: 'welkom',
      ring: 'Bel gerust aan',
      mail: (email, isNext) => (isNext ? `Of mail naar ${email}.` : `Mail naar ${email}.`),
      write: (isNext) =>
        isNext ? 'Of schrijf naar het adres hieronder.' : 'Schrijf naar het adres hieronder.',
      ask: 'Heb je een vraag over deze krant? Je familie helpt je graag verder.',
      publisher: 'Uitgegeven door',
      makers: 'Aan deze krant werkten',
      writtenBy: 'Geschreven door',
      madeFor: 'Gemaakt voor',
      others: (count) => (count === 1 ? 'nog iemand' : `nog ${count} anderen`),
      privacy: {
        title: 'De gordijnen dicht',
        text: 'Deze krant is alleen voor jou en je familie. Wij lezen niet mee, en we verkopen niets over jullie.',
      },
    },
    topics: {
      family_update: 'Nieuws',
      birthday: 'Verjaardagen',
      memory: 'Herinneringen',
      pet: 'Huisdieren',
    },
    ticket: {
      oneWay: 'Enkele reis',
      to: (name) => `naar ${name}`,
      order: (number) => `Bestelling ${number}`,
      pages: (count) => `${count} bladzijden`,
      class: 'Eerste klas',
      copies: (count) => (count === 1 ? 'Eén exemplaar' : `${count} exemplaren`),
    },
  },
  fr: {
    for: (name) => `Pour ${name}`,
    from: (name) => `De la part de ${name}`,
    yearbook: 'Livre de l’année',
    contents: 'Que trouve-t-on au kiosque ?',
    notes: 'De la place pour vos mots',
    darkroom: {
      title: 'Fraîchement développé',
      from: (name) => `De la chambre noire de ${name}`,
    },
    birthdays: {
      title: (months) =>
        months.length ? `Du gâteau en ${months.join(' et ')}` : 'Du gâteau sur la table',
      from: (count, name) =>
        count === 1 ? `Un anniversaire chez ${name}` : `${count} anniversaires chez ${name}`,
      turns: (name, age, isOver) =>
        age === null
          ? `${name} ${isOver ? 'a fêté' : 'fête'} son anniversaire`
          : `${name} ${isOver ? 'a eu' : 'aura'} ${age} ${age === 1 ? 'an' : 'ans'}`,
      you: 'C’est toi !',
    },
    belfry: {
      title: 'Écoutez ce qui arrive',
      closes: 'Le prochain journal se termine',
      question: 'Des nouvelles à raconter ?',
      text: 'Écrivez-les ici. Votre prochaine visite les accrochera pour vous à la corde à linge.',
    },
    colophon: {
      title: 'Qui habite derrière ce journal ?',
      mat: 'bienvenue',
      ring: 'Sonnez sans hésiter',
      mail: (email, isNext) => (isNext ? `Ou écrivez à ${email}.` : `Écrivez à ${email}.`),
      write: (isNext) =>
        isNext ? 'Ou écrivez à l’adresse ci-dessous.' : 'Écrivez à l’adresse ci-dessous.',
      ask: 'Une question sur ce journal ? Votre famille vous aide volontiers.',
      publisher: 'Édité par',
      makers: 'Ils ont fait ce journal',
      writtenBy: 'Écrit par',
      madeFor: 'Fait pour',
      others: (count) => (count === 1 ? 'une autre personne' : `${count} autres personnes`),
      privacy: {
        title: 'Les rideaux fermés',
        text: 'Ce journal est seulement pour vous et votre famille. Nous ne le lisons pas, et nous ne vendons rien à votre sujet.',
      },
    },
    topics: {
      family_update: 'Nouvelles',
      birthday: 'Anniversaires',
      memory: 'Souvenirs',
      pet: 'Animaux',
    },
    ticket: {
      oneWay: 'Aller simple',
      to: (name) => `pour ${name}`,
      order: (number) => `Commande ${number}`,
      pages: (count) => `${count} pages`,
      class: 'Première classe',
      copies: (count) => (count === 1 ? 'Un exemplaire' : `${count} exemplaires`),
    },
  },
  de: {
    for: (name) => `Für ${name}`,
    from: (name) => `Von ${name}`,
    yearbook: 'Jahrbuch',
    contents: 'Was liegt im Regal?',
    notes: 'Platz für eigene Worte',
    darkroom: {
      title: 'Frisch entwickelt',
      from: (name) => `Aus der Dunkelkammer von ${name}`,
    },
    birthdays: {
      title: (months) =>
        months.length ? `Kuchen im ${months.join(' und ')}` : 'Kuchen auf dem Tisch',
      from: (count, name) =>
        count === 1 ? `Ein Geburtstag bei ${name}` : `${count} Geburtstage bei ${name}`,
      turns: (name, age, isOver) =>
        age === null
          ? `${name} ${isOver ? 'hatte' : 'hat'} Geburtstag`
          : `${name} ${isOver ? 'wurde' : 'wird'} ${age}`,
      you: 'Das bist du!',
    },
    belfry: {
      title: 'Hör, was kommt',
      closes: 'Die nächste Zeitung schließt',
      question: 'Selbst Neuigkeiten?',
      text: 'Schreib sie hier auf. Wer zu Besuch kommt, hängt sie für dich an die Wäscheleine.',
    },
    colophon: {
      title: 'Wer wohnt hinter dieser Zeitung?',
      mat: 'willkommen',
      ring: 'Einfach klingeln',
      mail: (email, isNext) =>
        isNext ? `Oder per E-Mail an ${email}.` : `Per E-Mail an ${email}.`,
      write: (isNext) =>
        isNext ? 'Oder schreib an die Adresse unten.' : 'Schreib an die Adresse unten.',
      ask: 'Hast du eine Frage zu dieser Zeitung? Deine Familie hilft dir gern.',
      publisher: 'Herausgegeben von',
      makers: 'An dieser Zeitung arbeiteten',
      writtenBy: 'Geschrieben von',
      madeFor: 'Gemacht für',
      others: (count) => (count === 1 ? 'eine weitere Person' : `${count} weitere`),
      privacy: {
        title: 'Die Vorhänge zu',
        text: 'Diese Zeitung ist nur für dich und deine Familie. Wir lesen nicht mit, und wir verkaufen nichts über euch.',
      },
    },
    topics: {
      family_update: 'Neuigkeiten',
      birthday: 'Geburtstage',
      memory: 'Erinnerungen',
      pet: 'Haustiere',
    },
    ticket: {
      oneWay: 'Einfache Fahrt',
      to: (name) => `zu ${name}`,
      order: (number) => `Bestellung ${number}`,
      pages: (count) => `${count} Seiten`,
      class: 'Erste Klasse',
      copies: (count) => (count === 1 ? 'Ein Exemplar' : `${count} Exemplare`),
    },
  },
  en: {
    for: (name) => `For ${name}`,
    from: (name) => `From ${name}`,
    yearbook: 'Yearbook',
    contents: 'What is on the rack?',
    notes: 'Room for your own words',
    darkroom: {
      title: 'Freshly developed',
      from: (name) => `From the darkroom of ${name}`,
    },
    birthdays: {
      title: (months) => (months.length ? `Cake in ${months.join(' and ')}` : 'Cake on the table'),
      from: (count, name) =>
        count === 1 ? `A birthday at ${name}` : `${count} birthdays at ${name}`,
      turns: (name, age, isOver) =>
        age === null
          ? `${name} ${isOver ? 'had' : 'has'} a birthday`
          : `${name} ${isOver ? 'turned' : 'turns'} ${age}`,
      you: 'That is you!',
    },
    belfry: {
      title: 'Listen, what is coming',
      closes: 'The next gazette closes',
      question: 'News of your own?',
      text: 'Write it down here. Whoever visits you will hang it on the washing line for you.',
    },
    colophon: {
      title: 'Who lives behind this gazette?',
      mat: 'welcome',
      ring: 'Do ring the bell',
      mail: (email, isNext) => (isNext ? `Or mail ${email}.` : `Mail ${email}.`),
      write: (isNext) =>
        isNext ? 'Or write to the address below.' : 'Write to the address below.',
      ask: 'A question about this gazette? Your family is happy to help.',
      publisher: 'Published by',
      makers: 'Who made this gazette',
      writtenBy: 'Written by',
      madeFor: 'Made for',
      others: (count) => (count === 1 ? 'one other' : `${count} others`),
      privacy: {
        title: 'The curtains closed',
        text: 'This gazette is only for you and your family. We do not read along, and we sell nothing about you.',
      },
    },
    topics: {
      family_update: 'News',
      birthday: 'Birthdays',
      memory: 'Memories',
      pet: 'Pets',
    },
    ticket: {
      oneWay: 'One way',
      to: (name) => `to ${name}`,
      order: (number) => `Order ${number}`,
      pages: (count) => `${count} pages`,
      class: 'First class',
      copies: (count) => (count === 1 ? 'One copy' : `${count} copies`),
    },
  },
};

export const labelsFor = (locale: string): Labels =>
  labels[locale.slice(0, 2) as keyof typeof labels] ?? labels.en;

/** 'Lotte, Bram en Noor' */
export const listLabel = (names: readonly string[], locale: string) =>
  new Intl.ListFormat(locale, { type: 'conjunction' }).format(names);

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const format = (date: string, locale: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(date));

export const dayLabel = (date: string, locale: string) =>
  format(date, locale, { day: 'numeric', month: 'long' });
export const monthName = (date: string, locale: string) => format(date, locale, { month: 'long' });
export const monthLabel = (date: string, locale: string) => capitalise(monthName(date, locale));

/** 'Maandag 11 januari' */
export const weekdayLabel = (date: string, locale: string) =>
  capitalise(format(date, locale, { weekday: 'long', day: 'numeric', month: 'long' }));

/** 'Januari 2027' for days of one month, otherwise the first and the last day. */
export function periodLabel(start: string, end: string, locale: string): string {
  if (start.slice(0, 7) === end.slice(0, 7)) {
    return capitalise(format(start, locale, { month: 'long', year: 'numeric' }));
  }
  if (start.endsWith('-01-01') && end === `${start.slice(0, 4)}-12-31`) return start.slice(0, 4);
  const options = { day: 'numeric', month: 'long', year: 'numeric' } as const;
  return `${format(start, locale, options)} – ${format(end, locale, options)}`;
}
