import { type FamilyRole, hasFamilyPermission } from './families.js';

export const publicationTypes = ['gazette', 'yearbook', 'special'] as const;
export type PublicationType = (typeof publicationTypes)[number];

/** How a yearbook makes its chapters. */
export const editionGroupings = ['month', 'topic'] as const;
export type EditionGrouping = (typeof editionGroupings)[number];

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

/** `unavailable` may work later; with `invalid` the pages did not pass the checks. */
export const editionFailures = ['unavailable', 'invalid'] as const;
export type EditionFailure = (typeof editionFailures)[number];

/** The digital edition exists, so the whole family can read it. */
export const publishedEditionStatuses = [
  'rendered',
  'queued_for_print',
  'printing',
  'shipped',
  'delivered',
] as const satisfies readonly EditionStatus[];

interface EditionFacts {
  status: EditionStatus;
  /** `failed` says that making the pages went wrong, before or after approval. */
  approved: boolean;
}

/**
 * ADR-003: what is approved never changes, and a correction is a new version. So composing again
 * and reopening both leave this version as it is.
 */
export function editionRights(role: FamilyRole, { status, approved }: EditionFacts) {
  const manages = hasFamilyPermission(role, 'editions:manage');
  const open = status === 'draft' || status === 'review' || (status === 'failed' && !approved);
  return {
    canCompose: manages && open,
    canCancel: manages && open,
    canApprove: manages && status === 'review',
    /** Tries again to make the files of an approved edition. */
    canRender: manages && status === 'failed' && approved,
    canReopen:
      hasFamilyPermission(role, 'editions:reopen') &&
      (['rendered', 'shipped', 'delivered'].includes(status) || (status === 'failed' && approved)),
    canPrint: manages && (publishedEditionStatuses as readonly string[]).includes(status),
  };
}

export const documentTypes = ['preview', 'digital_pdf', 'print_pdf'] as const;
export type DocumentType = (typeof documentTypes)[number];

/** Each attempt writes files of its own, so a file that someone may be reading never changes. */
export const documentKey = (editionId: string, type: DocumentType, attempt: string) =>
  `editions/${editionId}/${type}-${attempt}.pdf`;
/** The pages of a preview as pictures, next to its PDF. Counts from 1. */
export const pageImageKey = (previewKey: string, page: number) =>
  `${previewKey.replace(/\.pdf$/, '')}/${page}.webp`;

export const PUBLICATION_QUEUE = 'publication';
export const COMPOSE_EDITION = 'compose';
export const RENDER_EDITION = 'render';
export interface PublicationJob {
  editionId: string;
}
