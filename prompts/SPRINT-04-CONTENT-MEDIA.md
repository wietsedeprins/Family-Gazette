# Sprint 4 — Content management and secure media uploads

## Requirements
- Create/edit/submit/archive messages with locale and message type.
- S3-compatible upload intent, signed upload URL, upload completion.
- Validate MIME signature, file size, extension, dimensions and checksum.
- Generate thumbnails and optimized image variants in worker.
- Support JPEG, PNG and HEIC via safe conversion pipeline; reject unsupported files clearly.
- Attach media to messages; configurable per-plan image limit.
- Feed UI with cursor pagination.
- Soft deletion; preserve immutable publication snapshots.

## Tests
- Unauthorized upload and cross-family media access denied.
- Spoofed MIME and oversized file rejected.
- Upload completion is idempotent.
- Message media ordering stable.
- Worker retry and failed processing state.
- Local MinIO workflow documented.

Commit: `feat: add family content and media`.
