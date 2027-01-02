import type {
  Birthday,
  Family,
  FamilyClosing,
  NotificationPreferences,
  NotificationTarget,
} from '@fgos/contracts';

/** What a phone has to know of a family to ring without the server. */
export interface FamilyDays {
  family: Pick<Family, 'id' | 'status' | 'role'>;
  birthdays: readonly Pick<Birthday, 'id' | 'name' | 'next'>[];
  closing: FamilyClosing['closing'];
}

export interface PlannedBell {
  id: string;
  title: string;
  body: string;
  /** On the clock of the phone: whoever travels is not woken up. */
  at: Date;
  target: NotificationTarget;
}

/** Of everything that the app plans, so a test bell or one of the server is never taken away. */
export const planPrefix = 'plan:';
/** iOS keeps 64 at most, and forgets the rest without a word. */
const MOST = 50;
const DAYS_BEFORE = 3;
const CLOSING_HOUR = 18;
const BIRTHDAY_HOUR = 9;

/** `day` is a date such as '2027-01-31'. */
function moment(day: string, hour: number, daysEarlier = 0): Date {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  return new Date(year, month - 1, date - daysEarlier, hour);
}

/**
 * The bells that a phone rings by itself: a gazette that closes, and birthdays. It cannot know what
 * happens while the app is closed, so the words stay true then too.
 */
export function planBells(
  families: readonly FamilyDays[],
  wishes: Pick<NotificationPreferences, 'closing' | 'birthdays'>,
  now: Date,
): PlannedBell[] {
  const bells = families
    .filter(({ family }) => family.status === 'active')
    .flatMap((days) => [
      ...(wishes.closing ? closingBells(days) : []),
      ...(wishes.birthdays ? birthdayBells(days) : []),
    ])
    .filter(({ at }) => at > now)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  // Somebody can be on the calendar of more than one family.
  const said = new Set<string>();
  return bells
    .filter(({ title, body, at }) => {
      const key = `${at.getTime()} ${title} ${body}`;
      return !said.has(key) && said.add(key);
    })
    .slice(0, MOST);
}

function closingBells({ family, closing }: FamilyDays): PlannedBell[] {
  if (!closing?.gazetteName || family.role === 'reader') return [];
  const { closesOn, later, wroteMyself, gazetteName } = closing;
  // Whoever wrote already did what the bell would ask.
  return [...(wroteMyself ? [] : [closesOn]), ...later].map((day) => ({
    id: `${planPrefix}closing:${family.id}:${day}`,
    title: `De krant van ${gazetteName} sluit over ${DAYS_BEFORE} dagen`,
    body: 'Hang er nog iets van jou bij. Eén foto of één zin is al nieuws.',
    at: moment(day, CLOSING_HOUR, DAYS_BEFORE),
    target: { kind: 'closing', familyId: family.id },
  }));
}

const birthdayBells = ({ family, birthdays }: FamilyDays): PlannedBell[] =>
  birthdays.map(({ id, name, next: { date, age } }) => ({
    id: `${planPrefix}birthday:${id}:${date}`,
    title: `${name} is jarig`,
    body: age === null ? 'Een kaartje doet altijd plezier.' : `${name} wordt vandaag ${age} jaar.`,
    at: moment(date, BIRTHDAY_HOUR),
    target: { kind: 'birthdays', familyId: family.id },
  }));

/** The page that a tap on a notification opens. */
export function pageFor(target: NotificationTarget) {
  const { familyId } = target;
  switch (target.kind) {
    case 'closing':
      return { pathname: '/families/[familyId]/schrijven', params: { familyId } } as const;
    case 'birthdays':
      return { pathname: '/families/[familyId]/verjaardagen', params: { familyId } } as const;
    case 'messages':
      return { pathname: '/families/[familyId]/waslijn', params: { familyId } } as const;
    case 'chat':
      return { pathname: '/families/[familyId]/over-de-straat', params: { familyId } } as const;
    case 'gazette': {
      const { editionId } = target;
      return { pathname: '/families/[familyId]/lezen', params: { familyId, editionId } } as const;
    }
  }
}
