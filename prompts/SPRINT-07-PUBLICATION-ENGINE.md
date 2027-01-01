# Sprint 7 — Gazette and yearbook publication engine

## Requirements
- Edition lifecycle: draft, composing, review, approved, rendered, queued_for_print, printing, shipped, delivered, failed, cancelled.
- Publication types: gazette, yearbook, special.
- Multiple recipient editions per family.
- Deterministic template/layout engine with versioned templates.
- Compose immutable content and layout snapshots.
- Support image-heavy and text-heavy layouts, page numbering, headers/footers and locale-aware typography.
- Yearbook grouping by month/topic with cover and contents page.
- Render preview PDF and digital PDF through isolated worker using Playwright.
- Store checksum, page count, file size and validation report.
- Print specifications configurable per provider (trim, bleed, safe area).
- Do not claim PDF/X unless verified by a validator.

## Tests
- Snapshot unchanged after source message edit.
- Multiple recipients generate separate editions.
- Same input/template produces deterministic layout output.
- Missing/low-resolution image flagged.
- Render worker retries safely.
- PDF opens and has expected page dimensions.

Commit: `feat: add publication and yearbook engine`.
