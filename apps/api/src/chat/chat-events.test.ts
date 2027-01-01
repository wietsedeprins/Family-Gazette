import { expect, it, vi } from 'vitest';
import type { ChatEvent } from '@fgos/domain';
import { ChatEvents } from './chat-events.js';

const event: ChatEvent = {
  type: 'chat.message_created',
  familyId: 'family',
  roomId: 'room',
  messageId: 'message',
  authorId: 'author',
  revision: 3,
};

it('announces a change to every API instance', async () => {
  const publish = vi.fn().mockResolvedValue(1);
  await new ChatEvents({ publish }).publish(event);
  expect(publish).toHaveBeenCalledWith('chat-events', JSON.stringify(event));
});

it('does not fail a message that is already stored', async () => {
  const publish = vi.fn().mockRejectedValue(new Error('down'));
  await expect(new ChatEvents({ publish }).publish(event)).resolves.toBeUndefined();
});
