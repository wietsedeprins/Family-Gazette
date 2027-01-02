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

How many photos a message holds depends on the plan of the family; see `BILLING.md`.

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

- `PRINT_PROVIDER`: whose page sizes, bleed and margins are used. See below for who prints.
- `PDF_BROWSER_PATH`: another Chromium than the downloaded one.
- A gazette takes a second or two, a yearbook of 300 messages about twenty seconds. One worker makes one edition at a time; start more workers for more.
- Work that takes too long or gets lost ends on `failed` and can be asked again. The worker looks for it every hour.

## Printing and delivery
The worker has to run, or an order stays on `queued`. It hands orders over, and every minute it looks for orders that got lost, asks printers how far theirs are, sends the mail about them and removes packages that nobody needs any more.

- `PRINT_PROVIDER`: who gets a new order. An order keeps its printer until somebody moves it.
  - `mock` prints nothing and delivers in four minutes. Production refuses it.
  - `in_house` makes a package for our own people, who report on the production board. The package is a ZIP with `krant.pdf` and `adresblad.pdf`, a page to put on top of the parcel.
  - `external` sends it to `PRINT_API_URL` with `PRINT_API_KEY`. All three `PRINT_API_*` and `PRINT_WEBHOOK_SECRET` values are needed together, and with them an order can also be moved there by hand.
- The external printer of this project speaks an agreement of our own, because no partner is chosen: `POST /orders`, `GET /orders/{reference}` and `POST /orders/{reference}/cancel`, with an `Idempotency-Key`. The file behind the signed address has to be fetched within ten minutes.
- 400, 409 and 422 from the printer mean that it refuses; everything else is tried three times.

The demo account `drukker@demo.local` works for the printing house. Its board is on the website, at `/drukkerij`. The same by hand, with its token:

```sh
curl "localhost:3001/api/v1/admin/print-orders?group=to_print" -H "authorization: Bearer $TOKEN"
curl localhost:3001/api/v1/admin/print-orders/$ORDER/package -H "authorization: Bearer $TOKEN"
curl -X POST localhost:3001/api/v1/admin/print-orders/$ORDER/progress -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"status":"printing"}'
```

Orders on `failed` are the dead letters; `group=failed` lists them. `unavailable`: the printer did not answer, and may have the order, so trying again uses the same reference. `rejected`: the printer refused. `invalid`: our own file is missing or damaged. Look at the reason first, then `retry` or `assign`.

In production the company itself needs a tenant of type `platform`, made in the database, with a membership for everyone at the board.

## Plans, payments and presents
See `BILLING.md` for the rules and for trying a payment. The worker has to run, or nothing renews, ends or is mailed. Every minute it asks about open payments, charges what is due, ends what is over, and sends the mail about it.

- `PAYMENT_PROVIDER`: `mock` or `mollie`. Production refuses `mock`.
- `MOLLIE_API_KEY`: keep it for as long as a Mollie payment is open or a subscription renews there, also after changing to another company.
- `API_URL`: where Mollie sends its messages. https in production.
- `GIFT_CODE_SECRET`: the same for the API and the worker. Changing it makes every code that is still out useless.
- `PLANS_FILE`: other plans, prices and limits. The same for the API and the worker. In a container the file has to be mounted.
- `SELLER_NAME`, `SELLER_ADDRESS`, `SELLER_VAT_NUMBER`: on every receipt.

Look at these: `SELECT status, count(*) FROM subscriptions GROUP BY 1;` and payments that stay open, `SELECT id, provider, purpose, created_at FROM payments WHERE status = 'pending' AND created_at < now() - interval '14 days';`. The log names a payment by its id when the company could not be asked (`could not be checked`), or reports another amount (`PaymentMismatch`), which a person has to look at.

A worker that was away for a month charges the periods that it missed one after the other, a minute apart. Move `current_period_end` first when that is not wanted.

A family whose payment arrives after the family was deleted gets nothing: the payment is there without a family, and has to be given back at the payment company.

## Production guidance
Do not deploy the local compose file unchanged. Use managed PostgreSQL, private S3 storage, managed Redis, secret manager, TLS ingress, separate worker scaling, database backups, object versioning, alerting, and EU-region providers. Use a real print partner only after validating their API, print specification, service-level agreement, data-processing terms and webhook security.
