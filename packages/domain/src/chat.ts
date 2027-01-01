import { type FamilyRole, hasFamilyPermission } from './families.js';

export const chatReportReasons = ['hurtful', 'too_personal', 'other'] as const;
export type ChatReportReason = (typeof chatReportReasons)[number];

export const chatReportOutcomes = ['dismissed', 'handled'] as const;
export type ChatReportOutcome = (typeof chatReportOutcomes)[number];

interface ChatActor {
  userId: string;
  role: FamilyRole;
  /** Set by an admin of the family: still reads along, no longer writes. */
  blocked: boolean;
}

/** Only the author changes the words. An admin can take a message away, never rewrite it. */
export function chatMessageRights(
  actor: ChatActor,
  message: { authorId: string; deleted: boolean },
) {
  const mine = actor.userId === message.authorId;
  const there = !message.deleted;
  return {
    canEdit: there && mine && canChat(actor),
    canDelete: there && (mine || hasFamilyPermission(actor.role, 'chat:moderate')),
    canReport: there && !mine,
  };
}

export function canChat({ role, blocked }: Omit<ChatActor, 'userId'>): boolean {
  return !blocked && hasFamilyPermission(role, 'chat:write');
}

/**
 * Says that something happened, never what was said: whoever receives it asks the API, which checks
 * access again. Meant for a WebSocket or SSE gateway and for notifications.
 */
export type ChatEvent =
  | {
      type: 'chat.message_created' | 'chat.message_edited' | 'chat.message_deleted';
      familyId: string;
      roomId: string;
      messageId: string;
      authorId: string;
      /** Clients that saw this revision can skip the event. */
      revision: number;
    }
  | { type: 'chat.message_reported'; familyId: string; roomId: string; messageId: string };

export interface ChatEventPublisher {
  /** Called after the change is stored. Never fails: polling finds what an event missed. */
  publish(event: ChatEvent): Promise<void>;
}

export const CHAT_EVENTS_CHANNEL = 'chat-events';
