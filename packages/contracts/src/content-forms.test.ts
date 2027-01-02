import { describe, expect, it } from 'vitest';
import type { Media } from './content.js';
import {
  checkPhoto,
  describeMessageDay,
  editPhoto,
  messageTitle,
  movePhoto,
  type PhotoSteps,
  uploadPhoto,
} from './content-forms.js';

const limits = {
  imagesPerMessage: 10,
  maxUploadBytes: 25 * 1024 * 1024,
  mimeTypes: ['image/jpeg' as const, 'image/png' as const, 'image/heic' as const],
};
const upload = { filename: 'zee.jpg', mimeType: 'image/jpeg', sizeBytes: 10 } as const;
const photo = (status: Media['status'], rejection: Media['rejection'] = null) => ({
  ok: true as const,
  data: {
    id: 'a',
    status,
    rejection,
    width: null,
    height: null,
    thumbnailUrl: null,
    displayUrl: null,
  },
});
const lost = { ok: false, status: undefined } as const;

function steps(answers: Awaited<ReturnType<PhotoSteps['check']>>[], arrives = true) {
  const calls: string[] = [];
  const next = (name: string) => async () => {
    calls.push(name);
    return answers.shift() ?? photo('processing');
  };
  const all: PhotoSteps = {
    request: async () => ({
      ok: true,
      data: { mediaId: 'a', uploadUrl: 'https://s.test', headers: {}, expiresAt: '' },
    }),
    send: async () => arrives,
    complete: next('complete'),
    check: next('check'),
  };
  return { all, calls };
}
const noPause = async () => {};

describe('a photo that is chosen', () => {
  it('gets its type from its name, because browsers often do not know HEIC', () => {
    expect(checkPhoto({ name: 'IMG_1.HEIC', size: 5 }, limits)).toEqual({
      ok: true,
      upload: { filename: 'IMG_1.HEIC', mimeType: 'image/heic', sizeBytes: 5 },
    });
  });

  it.each([
    ['kat.gif', 5, /JPEG/],
    ['zonder', 5, /JPEG/],
    ['zee.jpg', 26 * 1024 * 1024, /25 MB/],
    ['zee.jpg', 0, /leeg/],
  ])('is refused before the upload: %s of %i bytes', (name, size, problem) => {
    expect(checkPhoto({ name, size }, limits)).toMatchObject({
      ok: false,
      problem: expect.stringMatching(problem),
    });
  });
});

describe('uploading', () => {
  it('waits until the photo is ready', async () => {
    const { all, calls } = steps([photo('processing'), photo('processing'), photo('ready')]);
    expect(await uploadPhoto(upload, all, noPause)).toMatchObject({ ok: true });
    expect(calls).toEqual(['complete', 'check', 'check']);
  });

  it('completes again when the answer was lost', async () => {
    const { all, calls } = steps([lost, photo('processing'), lost, photo('ready')]);
    expect(await uploadPhoto(upload, all, noPause)).toMatchObject({ ok: true });
    expect(calls).toEqual(['complete', 'complete', 'check', 'complete']);
  });

  it.each([
    ['a refused photo', steps([photo('rejected', 'bad_dimensions')]), /drukken/],
    ['a failed photo', steps([photo('failed')]), /opnieuw/],
    ['a refusal of the API', steps([{ ok: false, status: 403 }]), /leest alleen mee/],
    ['a file that never arrives', steps([], false), /opnieuw/],
    ['a photo that is never ready', steps([]), /opnieuw/],
  ])('says what is wrong with %s', async (_case, { all }, problem) => {
    expect(await uploadPhoto(upload, all, noPause)).toEqual({
      ok: false,
      problem: expect.stringMatching(problem),
    });
  });
});

describe('editing', () => {
  const edit = async (answers: Awaited<ReturnType<PhotoSteps['check']>>[]) => {
    const { all, calls } = steps(answers);
    return { result: await editPhoto(() => all.complete('a'), all.check, noPause), calls };
  };

  it('asks once, and looks until the new photo is there', async () => {
    const { result, calls } = await edit([photo('processing'), lost, photo('ready')]);
    expect(result).toMatchObject({ ok: true });
    expect(calls).toEqual(['complete', 'check', 'check']);
    expect((await edit([photo('ready')])).calls).toEqual(['complete']);
  });

  it('says what is wrong', async () => {
    for (const [answer, problem] of [
      [{ ok: false, status: 400 } as const, /te klein/],
      [{ ok: false, status: 404 } as const, /wie de foto stuurde/],
      [photo('failed'), /opnieuw/],
    ] as const) {
      const { result } = await edit([answer]);
      expect(result).toEqual({ ok: false, problem: expect.stringMatching(problem) });
    }
    expect((await edit([lost])).result.ok).toBe(false);
  });
});

it('names a message by its first words, or by its photos', () => {
  const message = { authorName: 'Lotte', media: [photo('ready').data], body: '' };
  expect(messageTitle(message)).toBe('Foto van Lotte');
  expect(messageTitle({ ...message, body: 'Dag\n oma' })).toBe('Dag oma');
  expect(messageTitle({ ...message, body: 'woord '.repeat(40) }).length).toBeLessThan(91);
});

it('shows the year only when it is another one', () => {
  const now = new Date('2027-03-20T12:00:00Z');
  const day = (submittedAt: string) =>
    describeMessageDay({ submittedAt, createdAt: submittedAt }, now);
  expect(day('2027-03-14T12:00:00Z')).toBe('14 maart');
  expect(day('2026-12-24T12:00:00Z')).toBe('24 december 2026');
});

it('moves a photo one place, and never off the line', () => {
  const photos = ['a', 'b', 'c'].map((key) => ({ key }));
  const order = (key: string, by: -1 | 1) => movePhoto(photos, key, by).map((photo) => photo.key);
  expect(order('c', -1)).toEqual(['a', 'c', 'b']);
  expect(order('a', 1)).toEqual(['b', 'a', 'c']);
  expect(order('a', -1)).toEqual(['a', 'b', 'c']);
  expect(order('c', 1)).toEqual(['a', 'b', 'c']);
  expect(order('gone', 1)).toEqual(['a', 'b', 'c']);
});
