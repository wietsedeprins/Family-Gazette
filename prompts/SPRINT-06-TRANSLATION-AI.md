# Sprint 6 — Translation and AI-assisted layout

## Requirements
- Provider interfaces and mock providers for translation and AI.
- Translate message into requested target locales; preserve original body and source locale.
- Store provider, version, timestamps and review status.
- Translation is machine status until reviewed/approved.
- AI layout suggestions may recommend template, page grouping, crop focus and headline.
- AI must not invent facts, alter source content or publish automatically.
- User/admin must explicitly accept suggestions.
- Add cost/timeouts, retries, provider fallback and prompt versioning.
- Add privacy setting to disable external AI processing per tenant.

## Tests
- Mock provider deterministic.
- Original content never overwritten.
- Failed provider creates recoverable job state.
- AI suggestion cannot be auto-approved.
- Tenant opt-out prevents provider call.
- Translation locale validation.

Commit: `feat: add translation and ai layout assistance`.
