export * from './families.js';
export * from './organizations.js';
export * from './tenancy.js';

export const publicationTypes = ['gazette', 'yearbook', 'special'] as const;
export type PublicationType = (typeof publicationTypes)[number];

export const editionStatuses = [
  'draft',
  'composing',
  'review',
  'approved',
  'rendered',
  'queued_for_print',
  'printing',
  'shipped',
  'delivered',
  'failed',
  'cancelled',
] as const;
export type EditionStatus = (typeof editionStatuses)[number];

const editable: ReadonlySet<EditionStatus> = new Set(['draft', 'composing', 'review']);

/** ADR-003: content is frozen from approval onwards; a correction creates a new version. */
export function isEditionEditable(status: EditionStatus): boolean {
  return editable.has(status);
}
