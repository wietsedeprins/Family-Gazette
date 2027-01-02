import type { CropCorner, CropShape } from './photo-crop.js';
import {
  type ContentLimits,
  type CreateUploadRequest,
  type Media,
  type Message,
  type MessageType,
  type UploadIntent,
} from './content.js';
import { describeProblem } from './forms.js';
import { describeDay } from './organization-forms.js';

/** Dutch texts and steps for messages and photos, that the website and the app both use. */
export const messageTypeLabels: Record<MessageType, string> = {
  family_update: 'Nieuws',
  birthday: 'Verjaardag',
  memory: 'Herinnering',
  pet: 'Huisdier',
};
export const messageTypeOptions = Object.entries(messageTypeLabels).map(([value, label]) => ({
  value: value as MessageType,
  label,
}));

export const emptyMessage = 'Schrijf iets of kies een foto.';
export const photosBusy = 'Nog even geduld, niet alle foto’s zijn klaar.';
export const photosBroken = 'Haal eerst de foto weg die niet gelukt is, of probeer ze opnieuw.';
export const messageProblems: Record<number, string> = {
  400: 'Kijk je tekst en je foto’s even na.',
  403: 'Dit mag je niet bij dit bericht.',
  409: 'Dit bericht is intussen veranderd. Ga terug en open het opnieuw.',
};

const dayAndMonth = new Intl.DateTimeFormat('nl-BE', {
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Brussels',
});

/** When the family got to see the message; the year only when it is another one. */
export function describeMessageDay(
  { submittedAt, createdAt }: Pick<Message, 'submittedAt' | 'createdAt'>,
  now = new Date(),
): string {
  const moment = submittedAt ?? createdAt;
  const thisYear = new Date(moment).getFullYear() === now.getFullYear();
  return thisYear ? dayAndMonth.format(new Date(moment)) : describeDay(moment);
}

/** What someone hears instead of seeing the photos. */
export function describePhotos({ authorName, media }: Pick<Message, 'authorName' | 'media'>) {
  return media.length === 1 ? `Foto van ${authorName}` : `${media.length} foto’s van ${authorName}`;
}

/** The first words, for a title or a link. */
export function messageTitle(message: Pick<Message, 'authorName' | 'media' | 'body'>): string {
  const text = message.body.replace(/\s+/g, ' ');
  if (!text) return describePhotos(message);
  return text.length > 90 ? `${text.slice(0, 88).trimEnd()}…` : text;
}

const typesByExtension: Record<string, CreateUploadRequest['mimeType']> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  heif: 'image/heic',
};

export interface PhotoFile {
  name: string;
  size: number;
}
export type PhotoCheck = { ok: true; upload: CreateUploadRequest } | { ok: false; problem: string };

/** The type follows from the name, because browsers often do not know HEIC. */
export function checkPhoto({ name, size }: PhotoFile, limits: ContentLimits): PhotoCheck {
  const mimeType = typesByExtension[/\.([a-z]+)$/i.exec(name)?.[1]?.toLowerCase() ?? ''];
  if (!mimeType || !limits.mimeTypes.includes(mimeType)) {
    return { ok: false, problem: 'Kies een foto van het type JPEG, PNG of HEIC.' };
  }
  if (size > limits.maxUploadBytes) {
    const megabytes = Math.floor(limits.maxUploadBytes / 1024 / 1024);
    return { ok: false, problem: `Deze foto is te groot. Hoogstens ${megabytes} MB.` };
  }
  if (size === 0) return { ok: false, problem: 'Deze foto is leeg.' };
  return { ok: true, upload: { filename: name.slice(-255), mimeType, sizeBytes: size } };
}

const again = 'Dat lukte niet. Probeer het opnieuw.';
const rejections: Record<NonNullable<Media['rejection']>, string> = {
  unsupported: 'Dit is geen foto die we kennen. Kies JPEG, PNG of HEIC.',
  size_mismatch: again,
  checksum_mismatch: again,
  bad_dimensions: 'Deze foto is te klein of te groot om te drukken.',
  unreadable: 'Deze foto is beschadigd. Kies een andere.',
};

type Answer<T> = { ok: true; data: T } | { ok: false; status: number | undefined };

/** How the website and the app each do the steps of an upload. */
export interface PhotoSteps {
  request(upload: CreateUploadRequest): Promise<Answer<UploadIntent>>;
  /** Sends the file itself to the storage and says whether it arrived. */
  send(intent: UploadIntent): Promise<boolean>;
  complete(mediaId: string): Promise<Answer<Media>>;
  check(mediaId: string): Promise<Answer<Media>>;
}
export type PhotoResult = { ok: true; media: Media } | { ok: false; problem: string };

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

/** Uploads one photo and waits until the worker has made it ready, for about two minutes. */
export async function uploadPhoto(
  upload: CreateUploadRequest,
  steps: PhotoSteps,
  pause: (milliseconds: number) => Promise<void> = wait,
): Promise<PhotoResult> {
  const refused = (status: number | undefined): PhotoResult => ({
    ok: false,
    problem: describeProblem(status, {
      403: 'Je leest alleen mee, dus foto’s toevoegen kan niet.',
      409: again,
      429: 'Dat waren veel foto’s na elkaar. Probeer het straks opnieuw.',
    }),
  });
  const intent = await steps.request(upload);
  if (!intent.ok) return refused(intent.status);
  if (!(await steps.send(intent.data))) return { ok: false, problem: again };

  const { mediaId } = intent.data;
  // Completing can be repeated, and does nothing when the first time did arrive.
  const complete = () => steps.complete(mediaId);
  return untilReady(await complete(), { ...steps, again: complete }, refused, pause);
}

/** Looks until the worker is done with a photo. A lost connection is not the end. */
async function untilReady(
  first: Answer<Media>,
  steps: Pick<PhotoSteps, 'check'> & { again(): Promise<Answer<Media>> },
  refused: (status: number | undefined) => PhotoResult,
  pause: (milliseconds: number) => Promise<void>,
): Promise<PhotoResult> {
  let answer = first;
  for (let look = 0; look < 60; look++) {
    if (!answer.ok && answer.status !== undefined) return refused(answer.status);
    if (answer.ok) {
      const { status, rejection } = answer.data;
      if (status === 'ready') return { ok: true, media: answer.data };
      if (status === 'rejected')
        return { ok: false, problem: rejections[rejection ?? 'unreadable'] };
      if (status === 'failed') return { ok: false, problem: again };
    }
    // Every look waits a bit longer.
    await pause(Math.min(400 + look * 100, 2_500));
    answer = await (answer.ok ? steps.check(answer.data.id) : steps.again());
  }
  return { ok: false, problem: again };
}

/** Puts one photo a place earlier or later. The order of the photos is the order in the gazette. */
export function movePhoto<T extends { key: string }>(
  photos: readonly T[],
  key: string,
  by: -1 | 1,
): T[] {
  const at = photos.findIndex((photo) => photo.key === key);
  const photo = photos[at];
  if (!photo || at + by < 0 || at + by >= photos.length) return [...photos];
  const others = photos.filter((other) => other !== photo);
  return [...others.slice(0, at + by), photo, ...others.slice(at + by)];
}
export const movedText = (place: number, count: number) =>
  `De foto hangt nu op plaats ${place} van ${count}.`;

export const darkroomText =
  'Knip weg wat stoort en zet het licht goed. De foto zoals ze was, blijft bewaard.';
export const cropShapeLabels: Record<CropShape, string> = {
  free: 'Vrij',
  landscape: 'Liggend',
  portrait: 'Staand',
  square: 'Vierkant',
};
export const cropCornerLabels: Record<CropCorner, string> = {
  topLeft: 'Hoek linksboven',
  topRight: 'Hoek rechtsboven',
  bottomRight: 'Hoek rechtsonder',
  bottomLeft: 'Hoek linksonder',
};
export const photoLevels = [
  ['brightness', 'Helderheid'],
  ['contrast', 'Contrast'],
  ['saturation', 'Kleur'],
] as const;
/** With a sign, because 0 is the photo as it was. */
export const describeLevel = (value: number) =>
  value > 0 ? `+${value}` : value < 0 ? `−${-value}` : '0';

/** What can go wrong in the darkroom, by the status of the answer. */
export const editProblems = {
  400: 'Dit stuk is te klein om mooi te drukken. Neem een groter stuk.',
  403: 'Je leest alleen mee, dus foto’s bewerken kan niet.',
  404: 'Alleen wie de foto stuurde, kan ze bewerken.',
  409: 'Deze foto kan nu niet bewerkt worden. Probeer het straks opnieuw.',
  429: 'Dat waren veel foto’s na elkaar. Probeer het straks opnieuw.',
} as const;

/** Has an edited photo made out of the original, and waits until it is there. */
export async function editPhoto(
  make: () => Promise<Answer<Media>>,
  check: PhotoSteps['check'],
  pause: (milliseconds: number) => Promise<void> = wait,
): Promise<PhotoResult> {
  const refused = (status: number | undefined): PhotoResult => ({
    ok: false,
    problem: describeProblem(status, editProblems),
  });
  const first = await make();
  if (!first.ok) return refused(first.status);
  const look = () => check(first.data.id);
  return untilReady(first, { check, again: look }, refused, pause);
}
