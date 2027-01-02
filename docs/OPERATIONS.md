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

## Photos
The worker has to run, or a photo stays on `processing`. To follow one photo by hand, with a token and a family id:

1. `POST /families/{familyId}/media` with the file name, type and size gives `uploadUrl`.
2. `curl -X PUT -H 'content-type: image/jpeg' --data-binary @foto.jpg "$uploadUrl"`
3. `POST /media/{mediaId}/complete`, then `GET /media/{mediaId}` until it is `ready`.

The local storage is SeaweedFS (ADR-008), and its bucket is made when it starts. Port 9000 is open to the local network, so that a phone can upload; the files still need a signed address. A photo that keeps failing ends on `failed` after the last retry, and `complete` tries it again. Every hour the worker removes uploads that were never finished or attached to a message within 24 hours.

`IMAGES_PER_MESSAGE` sets the photos per message for each plan, for example `default=10,plus=20`.

In production the bucket needs: no public access, CORS that allows `PUT` from the website with the `content-type` header, a lifecycle rule that deletes `uploads/` after 2 days as a safety net, and `S3_PUBLIC_ENDPOINT` only if browsers reach it at another address than the servers.

## Translation and layout help
The worker has to run, or the work stays on `queued`. The mock translates by putting the language in front, such as `[fr-BE] Dag oma`, so nobody mistakes it for real work.

- `TRANSLATION_PROVIDER` and `AI_PROVIDER`: names in the order in which they are tried, or `none`. Production refuses `mock`.
- `ASSISTANCE_TIMEOUT`: the time for one call.
- `ASSISTANCE_MONTHLY_BUDGET_CENTS`: what one account may cost in a calendar month. Above it, translations fail with `budget` and layout falls back on the rules.

What it costs, by account: `SELECT tenant_id, purpose, outcome, count(*), sum(cost_micros) / 1e6 AS euro FROM provider_calls WHERE started_at >= date_trunc('month', now()) GROUP BY 1, 2, 3;`

## Gazettes and yearbooks
The worker has to run, and needs Chromium once: `pnpm browser:install`. Without it the worker warns when it starts, and an edition ends on `failed`.

To make one by hand, with a token, a family id and the id of a recipient:

```sh
curl -X POST localhost:3001/api/v1/families/$FAMILY/editions -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"recipientId":"'$RECIPIENT'","publicationType":"gazette","periodStart":"2027-01-01","periodEnd":"2027-01-31"}'
curl -X POST localhost:3001/api/v1/editions/$EDITION/compose -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{}'
curl localhost:3001/api/v1/editions/$EDITION/preview -H "authorization: Bearer $TOKEN"
```

`node scripts/smoke-edition.mjs` does all of it with the demo family, up to the finished PDF.

- `PRINT_PROVIDER`: whose page sizes, bleed and margins are used, `mock` or `in_house`. Both only make files.
- `PDF_BROWSER_PATH`: another Chromium than the downloaded one.
- A gazette takes a second or two, a yearbook of 300 messages about twenty seconds. One worker makes one edition at a time; start more workers for more.
- Work that takes too long or gets lost ends on `failed` and can be asked again. The worker looks for it every hour.

## Production guidance
Do not deploy the local compose file unchanged. Use managed PostgreSQL, private S3 storage, managed Redis, secret manager, TLS ingress, separate worker scaling, database backups, object versioning, alerting, and EU-region providers. Use a real print partner only after validating their API, print specification, service-level agreement, data-processing terms and webhook security.
