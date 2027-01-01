# Sprint 5 — Private family chat

## Requirements
- Create one default chat room per family.
- Membership derived from active family membership; enforce on every endpoint.
- Paginated chat history, send/edit/soft-delete messages, optional media attachment.
- In-app unread counters and notification event.
- Add abuse controls: rate limit, message length limit, report message, block/disable sender admin workflow.
- Start with REST polling; define event interface for future WebSocket/SSE.
- Do not expose chat to care staff unless explicit access scope includes content_and_chat.

## Tests
- Cross-family read/write forbidden.
- Removed member loses access.
- Attachment must be authorized and safe.
- Rate limit and message length validation.
- Unread counter behavior.

Commit: `feat: add private family chat`.
