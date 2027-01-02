import { describe, expect, it } from 'vitest';
import { editionRights, editionStatuses, pageImageKey, publishedEditionStatuses } from './index.js';

const before = ['draft', 'composing', 'review'];
const allowed = (role: Parameters<typeof editionRights>[0], right: string) =>
  editionStatuses.filter((status) => {
    const approved = !before.includes(status) && status !== 'failed';
    return Object.entries(editionRights(role, { status, approved })).some(
      ([name, can]) => name === right && can,
    );
  });

describe('editionRights', () => {
  it('composes until approval and approves only what was looked at', () => {
    expect(allowed('editor', 'canCompose')).toEqual(['draft', 'review', 'failed']);
    expect(allowed('editor', 'canApprove')).toEqual(['review']);
  });

  it('leaves reopening to an admin, and not while it is being printed', () => {
    expect(allowed('editor', 'canReopen')).toEqual([]);
    expect(allowed('editor', 'canPrint')).toEqual(publishedEditionStatuses);
    expect(allowed('contributor', 'canPrint')).toEqual([]);
    expect(allowed('family_admin', 'canReopen')).toEqual(['rendered', 'shipped', 'delivered']);
  });

  it('tries the files again after approval instead of composing again', () => {
    const rights = editionRights('editor', { status: 'failed', approved: true });
    expect(rights).toMatchObject({ canRender: true, canCompose: false, canCancel: false });
  });

  it('gives nothing to who only reads or writes', () => {
    for (const role of ['contributor', 'reader'] as const) {
      const rights = editionStatuses.flatMap((status) =>
        Object.values(editionRights(role, { status, approved: true })),
      );
      expect(rights).not.toContain(true);
    }
  });
});

it('keeps the pictures of a preview next to it', () => {
  expect(pageImageKey('editions/1/preview-a.pdf', 3)).toBe('editions/1/preview-a/3.webp');
});
