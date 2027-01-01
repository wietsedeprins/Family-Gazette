# Architecture Decision Records

## ADR-001: Modular monolith
Chosen to reduce operational complexity while preserving domain boundaries. Extract services only after performance or team ownership justifies it.

## ADR-002: Tenant boundary
Tenant is the billing/policy boundary; family and organization scopes further constrain access. A user can participate in multiple families.

## ADR-003: Immutable editions
Edition snapshots and rendered documents are immutable. Corrections create a new version and preserve the original artifact/audit trail.

## ADR-004: Provider adapters
Payments, print, shipping, translation, AI and email are interfaces. Local mode uses mocks, avoiding external credentials and costs.

## ADR-005: Hybrid printing
In-house production is an operator workflow; external production is an API adapter. Both share normalized order states and idempotency.

## ADR-006: AI governance
AI only suggests layouts and optional text refinements. Original content is retained; no AI-generated content is published without user approval.

## ADR-007: Migrations own the database schema
The supplied `database/init.sql` became the first Prisma migration, unchanged. Docker no longer runs it on start-up, because two sources for one schema drift apart and Prisma refuses to migrate a database it did not create.

## ADR-008: MinIO from quay.io
`minio/minio` and `minio/mc` are no longer available on Docker Hub. The compose file uses fixed versions from MinIO's own registry at quay.io. These images no longer receive updates, so they are for local development only; production uses managed S3 storage.

## ADR-009: Liveness and readiness are separate
`/health` always answers 200 while the process runs and lists the dependency status. `/ready` answers 503 when PostgreSQL or Redis is down, so an outage takes an instance out of rotation without restarting it.
