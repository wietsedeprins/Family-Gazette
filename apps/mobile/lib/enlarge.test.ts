import { untouchedPhoto, wholePhoto } from '@fgos/contracts';
import { expect, it } from 'vitest';
import { enlarge, fitInside, shownPart } from './enlarge';

const original = { width: 4_000, height: 3_000 };

it('makes the photo as large as the room allows', () => {
  expect(fitInside(original, { width: 400, height: 900 })).toEqual({ width: 400, height: 300 });
  expect(fitInside(original, { width: 400, height: 150 })).toEqual({ width: 200, height: 150 });
});

it('fills the paper with the whole photo, or with the part that stays', () => {
  const paper = { width: 400, height: 300 };
  expect(enlarge(original, 0, wholePhoto, paper)).toEqual({
    x: 0,
    y: 0,
    width: 400,
    height: 300,
    middle: { x: 200, y: 150 },
  });
  const corner = { x: 0.5, y: 0.5, width: 0.5, height: 0.5 };
  expect(enlarge(original, 0, corner, paper)).toMatchObject({
    x: -400,
    y: -300,
    width: 800,
    height: 600,
  });
});

it('draws a photo that lies on its side around the middle of the paper', () => {
  const paper = { width: 300, height: 400 };
  expect(enlarge(original, 90, wholePhoto, paper)).toEqual({
    x: -50,
    y: 50,
    width: 400,
    height: 300,
    middle: { x: 150, y: 200 },
  });
});

it('shows everything while cutting, and only the cut while the light is set', () => {
  const edit = { ...untouchedPhoto, crop: { x: 0, y: 0, width: 0.5, height: 1 } };
  expect(shownPart(edit, true)).toEqual(wholePhoto);
  expect(shownPart(edit, false)).toEqual(edit.crop);
});
