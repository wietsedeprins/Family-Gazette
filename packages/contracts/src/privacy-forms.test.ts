import { expect, it } from 'vitest';
import {
  type DataRequest,
  describeBlocker,
  describeDeletion,
  describeExport,
  describeVisit,
  scheduledText,
} from './index.js';

const request: DataRequest = {
  id: '0195d3c0-0000-7000-8000-000000000001',
  kind: 'export',
  status: 'queued',
  createdAt: '2027-01-02T10:00:00.000Z',
  scheduledFor: null,
  expiresAt: null,
  sizeBytes: null,
};

it('says what can be done about a copy of everything', () => {
  expect(describeExport(null)).toMatchObject({ busy: false });
  expect(describeExport(request).busy).toBe(true);
  const ready = {
    ...request,
    status: 'ready' as const,
    expiresAt: '2027-01-09T10:00:00.000Z',
    sizeBytes: 12_400_000,
  };
  expect(describeExport(ready)).toEqual({
    text: 'Het ligt klaar tot 9 januari 2027, 12 MB.',
    busy: false,
    file: request.id,
  });
  expect(describeExport({ ...ready, sizeBytes: 900 }).text).toContain('minder dan 1 MB');
  // Only a file that is there can be fetched.
  for (const status of ['expired', 'failed'] as const) {
    expect(describeExport({ ...ready, status }).file).toBeUndefined();
  }
});

it('says what goes along with an account, and what has to happen first', () => {
  const overview = { export: null, deletion: null, blockers: [], goesAlong: [], deletionDays: 30 };
  expect(describeDeletion(overview)[0]).toContain('Over 30 dagen');
  expect(describeDeletion(overview).join(' ')).not.toContain('gaat mee');
  expect(describeDeletion({ ...overview, goesAlong: ['A', 'B'] })[1]).toContain('A en B');
  expect(describeBlocker({ reason: 'family', name: 'Familie Peeters' })).toBe(
    'Jij bent de enige beheerder van Familie Peeters. Maak eerst iemand anders beheerder.',
  );
  expect(scheduledText({ scheduledFor: '2027-02-01T10:00:00.000Z' })).toContain('1 februari 2027');
});

it('tells who looked along, when and why', () => {
  expect(
    describeVisit({
      id: request.id,
      operatorName: 'Nora',
      reason: 'Ik kijk het adres na.',
      startedAt: '2027-01-02T09:12:00.000Z',
      endsAt: '2027-01-02T09:40:00.000Z',
      active: false,
    }),
  ).toEqual({
    who: 'Nora van Family Gazette',
    when: '2 januari, van 10.12 tot 10.40 uur',
    reason: 'Ik kijk het adres na.',
  });
});
