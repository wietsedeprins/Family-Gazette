import { describe, expect, it } from 'vitest';
import { canChat, chatMessageRights, type FamilyRole } from './index.js';

const actor = (role: FamilyRole, blocked = false) => ({ userId: 'karim', role, blocked });
const own = { authorId: 'karim', deleted: false };
const other = { authorId: 'lotte', deleted: false };

describe('a chat message', () => {
  it('belongs to its author', () => {
    expect(chatMessageRights(actor('contributor'), own)).toEqual({
      canEdit: true,
      canDelete: true,
      canReport: false,
    });
    expect(chatMessageRights(actor('editor'), other)).toEqual({
      canEdit: false,
      canDelete: false,
      canReport: true,
    });
  });

  it('can be taken away by an admin, not rewritten', () => {
    expect(chatMessageRights(actor('family_admin'), other)).toEqual({
      canEdit: false,
      canDelete: true,
      canReport: true,
    });
  });

  it('can still be taken back by someone who may no longer write', () => {
    for (const silenced of [actor('contributor', true), actor('reader')]) {
      expect(canChat(silenced)).toBe(false);
      expect(chatMessageRights(silenced, own)).toMatchObject({ canEdit: false, canDelete: true });
    }
  });

  it('offers nothing once it is deleted', () => {
    expect(chatMessageRights(actor('family_admin'), { ...other, deleted: true })).toEqual({
      canEdit: false,
      canDelete: false,
      canReport: false,
    });
  });
});
