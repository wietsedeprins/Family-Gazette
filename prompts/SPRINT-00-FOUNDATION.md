# Sprint 0 — Repository foundation and local infrastructure

You are implementing Sprint 0 of Family Gazette OS. Read `CLAUDE.md`, `README.md`, `docs/ARCHITECTURE.md` and `docker-compose.yml`.

## Objectives
- Inspect repository and preserve existing work.
- Create pnpm + Turborepo monorepo with apps/api (NestJS), apps/web (Next.js), apps/mobile (Expo), apps/worker, packages/contracts, packages/database, packages/domain, packages/integrations, packages/publication and packages/config.
- Configure strict TypeScript, ESLint, Prettier, environment validation and shared scripts.
- Make Docker infrastructure start reliably.
- Add `/api/v1/health` and readiness checks for database and Redis.
- Add basic web landing page and mobile starter screen.
- Add CI workflow for install, lint, typecheck, tests and build.

## Acceptance tests
- `docker compose up -d postgres redis minio minio-init mailpit` succeeds.
- `pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` succeed.
- API health endpoint returns 200 and dependency status.
- No secrets committed.
- Document exact local startup and reset commands.

## Execution
Implement, run all checks, inspect `git diff`, commit `chore: establish monorepo foundation`. Do not claim a check passed unless it was actually run.
