# Local and Production Operations

## Local
- `cp .env.example .env`
- `pnpm infra:up`
- `docker compose ps`
- `docker compose logs -f`
- Start apps with `pnpm dev` after `pnpm db:migrate`.
- Reset local data: `docker compose down -v` (destructive).

## Service URLs
- Web: http://localhost:3000
- API: http://localhost:3001
- S3 storage: http://localhost:9000
- Mailpit: http://localhost:8025
- PostgreSQL: localhost:5432
- Redis: localhost:6379

## Production guidance
Do not deploy the local compose file unchanged. Use managed PostgreSQL, private S3 storage, managed Redis, secret manager, TLS ingress, separate worker scaling, database backups, object versioning, alerting, and EU-region providers. Use a real print partner only after validating their API, print specification, service-level agreement, data-processing terms and webhook security.
