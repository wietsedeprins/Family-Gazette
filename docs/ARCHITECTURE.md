# Technical Architecture

## 1. Architecture decisions

- Modular monolith for the first commercial release.
- Monorepo with pnpm workspaces and Turborepo.
- NestJS API with domain modules.
- Next.js web app; React Native/Expo mobile app.
- PostgreSQL 16 as transactional source of truth.
- Redis + BullMQ for background jobs.
- S3-compatible object storage for media and generated publications.
- Playwright/Chromium HTML-to-PDF rendering, with print validation.
- Provider adapters for payments, printing, shipping, AI, translation, email and push.
- Local development must use mock adapters and seeded fixtures.

## 2. Monorepo target

apps/
  api/                 NestJS REST API
  web/                 Next.js family and admin web application
  mobile/              Expo iOS/Android application
  worker/              BullMQ worker process
packages/
  contracts/           DTOs, schemas, API types
  database/            Prisma schema, migrations, seed
  design/              shared palette and illustration for web, app and print
  domain/              domain types and business rules
  integrations/        provider interfaces and mock adapters
  publication/         layout engine and PDF renderer
  ui/                  shared design tokens/components where practical
  config/              eslint, tsconfig, environment validation
docs/
  ARCHITECTURE.md
  API.md
  SECURITY.md
  OPERATIONS.md
  BILLING.md

## 3. Domain modules

Identity: users, sessions, MFA-ready authentication, invitations.
Tenancy: tenants, memberships, roles, authorization scopes.
Families: family lifecycle, membership, recipients, family preferences.
Organizations: care organizations, sites, residents, family links, staff access.
Content: messages, media upload lifecycle, metadata, moderation, retention.
Chat: family rooms, membership, messages, attachments, reporting and moderation.
Subscriptions: plans, recurring billing, gift subscriptions, payment webhooks.
Translation: source locale, translation jobs, versioned translations, review state.
AI layout: optional layout recommendations; deterministic layout fallback is mandatory.
Publication: editions, immutable snapshots, templates with an automatic arrangement per page, preview and PDF generation.
Print: in-house and external provider routing, order idempotency, production status.
Delivery: shipping labels, tracking and delivery state.
Notifications: email, push, in-app notifications and user preferences.
Admin: platform operations, support access, audit and analytics.

## 4. Tenant model

A tenant is a billing and policy boundary. Consumer tenant = family account owner; care tenant = organization. A family can be linked to a care recipient through resident_family_links. Users may belong to multiple tenants and families.

Never trust tenant_id supplied by client without membership authorization. Resolve active tenant context from authenticated membership. Every repository query must include tenant scope. Add PostgreSQL RLS policies after the first working domain implementation; application authorization remains mandatory.

## 5. Publication pipeline

1. Scheduler selects due family/recipient publication runs.
2. Create edition and freeze content snapshot.
3. Resolve recipient locale and translation policy.
4. Run translations where needed; retain source text.
5. Run deterministic layout engine; AI can recommend layout but cannot invent or rewrite user content without explicit approval.
6. Render HTML and PDF in isolated worker.
7. Validate page dimensions, fonts, image resolution, bleed, margins and PDF integrity.
8. Store immutable print and digital artifacts with SHA-256 checksums.
9. User/admin approves the proof. Steps 2 to 8 make the proof; the print file is made after approval (ADR-033).
10. Route print order to in-house queue or external provider.
11. Process provider callbacks idempotently; update shipment tracking.
12. Publish digital edition behind authenticated access.

Print-ready PDFs must define trim size, bleed, safe area, color profile policy and embedded fonts per print partner. Do not claim PDF/X compliance until a real validator confirms it.

## 6. Hybrid production routing

PrintProvider interface:
- submit(order)
- getStatus(order)
- cancel(order)
- readEvent(body, signature), for a printer that sends news by itself

InHousePrintProvider uses the production board and a downloadable package. ExternalPrintProvider uses a provider API. Both use one reference per hand-over as idempotency key, and the same words for how far an order is. MockPrintProvider is default in local mode. A plan holds a number of copies, so an order has no price of its own. See ADR-036 and ADR-037.

`PaymentProvider` in the same package has `createCheckout`, `charge`, `getPayment` and `readWebhook`, with `mock` and `mollie`. See ADR-039 and `BILLING.md`.

## 7. AI and translation

`TranslationProvider.translate` and `AiProvider.suggestLayout` are in `packages/integrations`, with deterministic mocks. Their output is an untrusted suggestion: the worker validates it, a person approves it, and nothing publishes it. The original stays as it is, and every translation keeps its source text, provider, version, times and reviewer. The worker checks the setting and the budget of the account before each call and goes on to the next provider when one fails; layout then falls back on rules in `packages/domain`. See ADR-028 to ADR-030.

## 8. Security and privacy

- GDPR data minimization, purpose limitation, export and deletion workflows.
- Consent and lawful basis documented per processing purpose.
- Private object storage; short-lived signed URLs.
- Validate file signatures, MIME, size and image dimensions; malware scanning adapter in production.
- Rate-limit login, invite, upload, chat and public redemption endpoints.
- Argon2id password hashing; access tokens short-lived; refresh-token rotation and revocation.
- Audit admin/support access and sensitive changes.
- Avoid putting message bodies, access tokens or personal data in logs.
- Organization staff access must be scoped to assigned sites/residents.
- Do not use family content to train AI models.
- Data processing agreements and EU-region hosting required for production.
- Define retention/deletion policy for media, chat, backups and print artifacts.
- DPIA assessment recommended before care-organization rollout, especially where resident data or vulnerable people are involved.

## 9. Reliability and observability

- Structured JSON logs with correlation_id.
- Health/readiness endpoints.
- Queue retry with exponential backoff and dead-letter handling.
- Idempotency for payment and print operations.
- Database migrations are forward-only and tested.
- Metrics: queue depth, render latency, failures, print turnaround, payment webhook failures.
- Backups: automated daily database backups, tested restore procedure, object storage versioning.
