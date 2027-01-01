# Sprint 10 — Admin, observability, security and release hardening

## Requirements
- Platform admin dashboard for users, tenants, families, editions, print orders, subscriptions and audit logs.
- Support access must be time-bound, reason-required and fully audited.
- Metrics and structured logs with correlation IDs.
- Health/readiness endpoints and worker queue visibility.
- Add PostgreSQL RLS policies and tests for tenant-scoped tables.
- Add data export and deletion request workflows.
- Add retention configuration and privacy documentation.
- Add backup/restore runbook.
- Add accessibility checks and responsive UI review.
- Add E2E test journey: register -> create family -> invite -> add recipient -> upload photos -> create messages -> render edition -> digital view -> mock print -> gift subscription.
- Verify all local services and CI.

## Release acceptance
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, `pnpm build` pass.
- Docker infrastructure healthy.
- No cross-tenant leakage.
- No secrets or real customer data in fixtures.
- Document known limitations and production checklist.

Commit: `feat: complete admin and production hardening`.
