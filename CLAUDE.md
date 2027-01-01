# CLAUDE.md — Family Gazette OS

## Mission
Build a production-minded SaaS platform that turns family and care-organization content into digital and printed gazettes and yearbooks.

## Non-negotiable decisions
- Product name: Family Gazette OS.
- Markets: B2C and B2B, international architecture with Belgium first.
- Clients: responsive web + React Native/Expo iOS and Android.
- Commercial model: own consumer brand.
- Production: hybrid in-house print workflow and external print-provider adapters.
- Features: multiple recipients, care organizations, yearbooks, digital editions, AI-assisted layout, automatic translation, gift subscriptions, family chat.
- Architecture: modular monolith first; NestJS, Next.js, Expo, PostgreSQL, Redis/BullMQ, S3-compatible storage, Playwright PDF.
- Local development must be fully testable without paid third-party accounts.

## Engineering rules
1. Inspect the repository and existing code before changing it.
2. Do not overwrite user work. Keep changes scoped and explain migrations.
3. TypeScript strict mode. Avoid `any`; validate all external input.
4. Use domain modules and provider interfaces. No provider SDK calls inside domain services.
5. Mock providers are the default in local/test environments.
6. Every tenant-owned query must enforce tenant and family/organization access.
7. Use DTO validation, consistent error envelopes, pagination and correlation IDs.
8. Payment, print and webhook operations must be idempotent.
9. Keep immutable edition snapshots and immutable generated artifact versions.
10. AI and translation output are suggestions/derived content. Preserve source text and require explicit approval before publication.
11. Never log passwords, tokens, private message bodies, signed URLs or sensitive personal data.
12. Add unit, integration and e2e tests for each feature.
13. Add migration and seed changes with tests.
14. Use accessible UI patterns and responsive layouts.
15. Update documentation and `.env.example` when configuration changes.

## Required commands
Create and maintain:
- `pnpm lint`
- `pnpm typecheck`
- `pnpm test`
- `pnpm test:e2e`
- `pnpm build`
- `pnpm db:migrate`
- `pnpm db:seed`

All commands must work locally. If a command cannot run, report the exact reason; do not claim success.

## Definition of done for every sprint
- Feature implemented end-to-end where applicable.
- Unit and integration tests added.
- Authorization tests include forbidden cross-family and cross-tenant access.
- Lint, typecheck, tests and build pass.
- Docker local environment starts successfully.
- README and relevant docs updated.
- No secrets committed.
- Git diff reviewed; commit created with conventional message only after tests pass.
- Final report includes changed files, commands executed, results, known limitations and manual Docker test steps.

## Product safety and privacy
Family content is private by default. Do not add public family pages. Care staff access is limited to assigned organization/site/resident. Provide export and deletion workflows. Do not use customer content for model training. Do not represent the product as a medical-record system.

## Sprint execution
Read the relevant prompt in `prompts/` and execute only that sprint. First inspect repository state, then plan, implement, test, document and commit. Ask before destructive operations, production deployment, paid provider activation or schema changes that delete data.
