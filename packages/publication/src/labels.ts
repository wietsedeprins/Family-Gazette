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
