import { expect, it } from 'vitest';
import { type FamilyDays, pageFor, planBells } from './bell-plan';

const familyId = '4c5c8218-e6d1-4107-b303-b59fdc0ba050';
const both = { closing: true, birthdays: true };
const now = new Date(2027, 0, 14, 12);
const birthday = (name: string, date: string, age: number | null = null) => ({
  id: `${name}-id`,
  name,
  next: { date, age },
});
const family = (change: Partial<FamilyDays> = {}): FamilyDays => ({
  family: { id: familyId, status: 'active', role: 'contributor' },
  birthdays: [],
  closing: {
    closesOn: '2027-01-31',
    daysLeft: 17,
    messages: 2,
    wroteMyself: false,
    gazetteName: 'Oma Jeanne',
    later: ['2027-02-28', '2027-03-31'],
  },
  ...change,
});

it('rings three days before a gazette closes, at six in the evening', () => {
  const bells = planBells([family()], both, now);
  expect(bells.map(({ at }) => at)).toEqual([
    new Date(2027, 0, 28, 18),
    new Date(2027, 1, 25, 18),
    new Date(2027, 2, 28, 18),
  ]);
  expect(bells[0]).toMatchObject({
    id: `plan:closing:${familyId}:2027-01-31`,
    title: 'De krant van Oma Jeanne sluit over 3 dagen',
    target: { kind: 'closing', familyId },
  });
});

it('leaves the gazette of now alone for whoever wrote, and every one for who cannot', () => {
  const { closing } = family();
  const wrote = family({ closing: closing && { ...closing, wroteMyself: true } });
  expect(planBells([wrote], both, now)).toHaveLength(2);
  const reader = family({ family: { id: familyId, status: 'active', role: 'reader' } });
  const nobody = family({ closing: closing && { ...closing, gazetteName: null } });
  const paused = family({ family: { id: familyId, status: 'paused', role: 'family_admin' } });
  expect(planBells([reader, nobody, paused, family({ closing: null })], both, now)).toEqual([]);
});

it('rings at nine for a birthday, and not for one that is behind us', () => {
  const birthdays = [
    birthday('Noor', '2027-01-15', 6),
    birthday('Karim', '2027-01-14', 41),
    birthday('Jeanne', '2027-03-01'),
  ];
  const bells = planBells([family({ closing: null, birthdays })], both, now);
  expect(bells.map(({ title, body }) => `${title}. ${body}`)).toEqual([
    'Noor is jarig. Noor wordt vandaag 6 jaar.',
    'Jeanne is jarig. Een kaartje doet altijd plezier.',
  ]);
  expect(bells[0]?.at).toEqual(new Date(2027, 0, 15, 9));
});

it('plans only what somebody wants', () => {
  const days = family({ birthdays: [birthday('Noor', '2027-01-15', 6)] });
  const kinds = (wishes: typeof both) => [
    ...new Set(planBells([days], wishes, now).map(({ target }) => target.kind)),
  ];
  expect(kinds({ closing: false, birthdays: true })).toEqual(['birthdays']);
  expect(kinds({ closing: true, birthdays: false })).toEqual(['closing']);
  expect(kinds({ closing: false, birthdays: false })).toEqual([]);
});

it('says the same thing once, and no more than a phone keeps', () => {
  const noor = [birthday('Noor', '2027-01-15', 6)];
  const other = { id: familyId.replace('4', '5'), status: 'active', role: 'reader' } as const;
  const twice = [
    family({ closing: null, birthdays: noor }),
    family({ family: other, birthdays: noor }),
  ];
  expect(planBells(twice, both, now)).toHaveLength(1);

  const many = Array.from({ length: 90 }, (_, at) => birthday(`Neef ${at}`, '2027-06-01'));
  const bells = planBells([family({ birthdays: many })], both, now);
  expect(bells).toHaveLength(50);
  // What comes first stays.
  expect(bells.slice(0, 3).map(({ target }) => target.kind)).toEqual(Array(3).fill('closing'));
});

it('opens the page that a bell is about', () => {
  expect(pageFor({ kind: 'chat', familyId }).pathname).toBe('/families/[familyId]/over-de-straat');
  expect(pageFor({ kind: 'gazette', familyId, editionId: familyId })).toEqual({
    pathname: '/families/[familyId]/lezen',
    params: { familyId, editionId: familyId },
  });
});
