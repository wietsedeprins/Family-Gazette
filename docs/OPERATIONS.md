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
- Worker: http://localhost:3002/ready
- PostgreSQL: localhost:5432
- Redis: localhost:6379

## Photos
The worker has to run, or a photo stays on `processing`. To follow one photo by hand, with a token and a family id:

1. `POST /families/{familyId}/media` with the file name, type and size gives `uploadUrl`.
2. `curl -X PUT -H 'content-type: image/jpeg' --data-binary @foto.jpg "$uploadUrl"`
3. `POST /media/{mediaId}/complete`, then `GET /media/{mediaId}` until it is `ready`.

The local storage is SeaweedFS (ADR-008), and its bucket is made when it starts. Port 9000 is open to the local network, so that a phone can upload; the files still need a signed address. A photo that keeps failing ends on `failed` after the last retry, and `complete` tries it again. Every hour the worker removes uploads that were never finished or attached to a message within 24 hours.

The full size of every photo is kept (ADR-049). Count on 5 to 12 MB for a JPEG of a phone, and 30 MB or more for one that arrives as HEIC or PNG. An edited photo adds about 3 MB. When storage becomes expensive, `media/*/original` can move to a cheaper class with direct access, because it is only read for editing and for a copy of somebody's data.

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
- `SELLER_NAME`, `SELLER_ADDRESS`, `SELLER_VAT_NUMBER`: on every receipt and on the contact page. The name and address are also on the last page of every gazette made from then on.
- `CONTACT_EMAIL`: where questions from the contact page go, and withdrawals that a person has to settle within 14 days. The same for the API and the worker. `CONTACT_PHONE` is optional. Both are printed on the last page of a gazette, once `SELLER_ADDRESS` is filled in.

Withdrawals whose money is not back yet: `SELECT w.id, w.received_at, w.by_hand, p.receipt_number FROM withdrawals w LEFT JOIN payments p ON p.id = w.payment_id WHERE p.status = 'paid' OR p.id IS NULL ORDER BY 2;`

Look at these: `SELECT status, count(*) FROM subscriptions GROUP BY 1;` and payments that stay open, `SELECT id, provider, purpose, created_at FROM payments WHERE status = 'pending' AND created_at < now() - interval '14 days';`. The log names a payment by its id when the company could not be asked (`could not be checked`), or reports another amount (`PaymentMismatch`), which a person has to look at.

A worker that was away for a month charges the periods that it missed one after the other, a minute apart. Move `current_period_end` first when that is not wanted.

A family whose payment arrives after the family was deleted gets nothing: the payment is there without a family, and has to be given back at the payment company.

## Reminders
The worker looks every half hour which gazettes close within three days, and mails who did not write yet, between 9 and 20 hours for the family. To see one now, set the closing day of a family to tomorrow (`PATCH /families/{familyId}` with `closingDay`) for a family with a recipient, restart the worker, and open Mailpit. Nobody gets a second mail for the same closing day; delete the row in `closing_reminders` to try again.

## Notifications on phones
- `PUSH_PROVIDER`: `mock`, `expo` or `none`. Production refuses `mock`. `none` sends nothing; what a phone plans by itself goes on.
- `EXPO_ACCESS_TOKEN`: only for an Expo project that asks for it.

The worker looks every half minute what is new, and is silent between 21 and 8 hours for the family. Nobody hears the same thing twice: `push_notifications` holds what was told. Expo says later whether a phone is gone, and then its address is deleted.

Before `expo` works: an Apple developer account, an app of our own made with EAS, and its project id in `extra.eas.projectId` of `apps/mobile/app.json`. The app gives its address only then. Nothing of this was tried with a real phone yet. Take Expo up in the list of companies that handle data, with its terms.

What a phone plans by itself can be tried in Expo Go on an iPhone: put a birthday of tomorrow on the calendar, or press "Laat de klok eens horen". Expo Go on Android cannot do it.

## Running the platform
The demo account `beheer@demo.local` runs the platform, on the website at `/beheer`. The same by hand, with its token:

```sh
curl localhost:3001/api/v1/admin/overview -H "authorization: Bearer $TOKEN"
curl "localhost:3001/api/v1/admin/families?q=Peeters" -H "authorization: Bearer $TOKEN"
curl -X POST localhost:3001/api/v1/admin/support-access -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"familyId":"'$FAMILY'","reason":"De krant van oma kwam niet aan.","minutes":30}'
```

The numbers about visitors, use and money, for the last twelve weeks or for one month. The seed makes up twelve weeks of visitors:

```sh
curl "localhost:3001/api/v1/admin/statistics?weeks=12" -H "authorization: Bearer $TOKEN"
curl "localhost:3001/api/v1/admin/statistics?month=2027-01" -H "authorization: Bearer $TOKEN"
```

What needs attention, and what to do:
- `failedPrintOrders`, `failedEditions`: see the parts above.
- `openPayments`: open for more than a day. Look at the payment company.
- `pastDueSubscriptions`: the worker tries again by itself and mails the family.
- `scheduledDeletions`: nothing to do. People leave in 30 days.
- `failedExports`: the person can ask again. Look in the log of the worker for the reason.
- `failed` of a queue: work that used up its attempts in the last week. It is kept a week to look at.

In production the first person is made in the database: a tenant of type `platform` and a membership with the role `owner`. Give the printing house `editor`.

## Health, metrics and logs
| | API | Worker |
| --- | --- | --- |
| Lives | `/api/v1/health` | `:3002/health` |
| Can work, else 503 | `/api/v1/ready` | `:3002/ready` |
| Prometheus | `/api/v1/metrics` | `:3002/metrics` |

Metrics need `authorization: Bearer $METRICS_TOKEN`. Keep the port of the worker inside the network. When the port is taken the worker says so in its log and works on.

Worth an alert:
- `http_request_duration_seconds` with a status of 500 or more, or a 95th percentile above half a second.
- `queue_jobs{state="waiting"}` that keeps growing, or no `job_duration_seconds` at all: no worker runs.
- `queue_jobs{state="failed"}` that grows.
- `print_orders{status="failed"}` above zero, and `print_turnaround_seconds` above what was promised.
- `provider_cost_micros` near the budget.

Logs are one JSON object per line. Every answer of the API has `x-correlation-id`. That id is `correlation_id` in the log of the API and of the work that the request started in the worker, so one search finds both. Callers can send their own.

## Backup and restore
Two things hold everything: PostgreSQL and the file storage. Redis holds work that is going on, and every part of the worker looks for lost work by itself, so Redis can start empty.

**Backup.** In production:
- The managed database with point-in-time recovery, encrypted, in the EU, kept for 14 days, and one copy a day in another account or region.
- The bucket with versioning, and deleted versions removed after 14 days. Otherwise a deleted photo would stay for ever.
- Keep both periods shorter than `ACCOUNT_DELETION_DAYS`. See the last step below for the reason.
- The secrets in a secret manager. Without `GIFT_CODE_SECRET` the codes that are out are lost.

By hand: `pg_dump --format custom "$DATABASE_URL" > backup.dump`.

**Test.** `scripts/check-backup.sh` makes a backup of the local database, puts it back on an empty server of its own, and compares the rows of every table and the policies. CI does the same. Do it with a real backup every quarter, and write down how long it took.

**Restore.**
1. Stop the API and the worker. A worker on an old database would charge and mail again what was done since.
2. Make an empty database, and first the role that is in no backup: `CREATE ROLE fgos_scoped NOLOGIN; GRANT fgos_scoped TO <user of the application>;`
3. `pg_restore --exit-on-error --no-owner --dbname "$DATABASE_URL" backup.dump`
4. `pnpm db:migrate`, when the code is newer than the backup.
5. Empty Redis.
6. Compare with the payment company and the printer before the worker starts: what was paid, charged or ordered after the backup is not in it. An order has the same reference there, and a charge the same key, so a second try gives no second parcel or payment as long as the company remembers them.
7. Start the API, look at `/ready`, sign in, open a gazette with photos. Then start the worker.
8. Accounts that were deleted after the backup are back, with their request still `scheduled`. Their date has passed, so the first round of the worker deletes them again. That works because a request is 30 days older than the deletion, and so is in every backup that is younger than that. Requests that were called off or made after the backup are lost: tell people who did that.

Rows that point to a file that is gone show a broken photo and nothing worse. An export leaves it out.

## Before going live
Besides the lists in `SECURITY.md`, `PRIVACY.md` and `BILLING.md`:
- [ ] Hosting in the EU: PostgreSQL, Redis, private bucket, containers for API, worker and website, TLS.
- [ ] `NODE_ENV=production`. The applications then refuse to start with mocks, local secrets or http addresses.
- [ ] The user of the database may be the owner of the tables, and no superuser. It has to be a member of `fgos_scoped`, and may make that role during the first migration.
- [ ] A mail company, with SPF, DKIM and DMARC on the domain.
- [ ] A printing house and a payment company, tried with real orders and small amounts.
- [ ] Alerts from the list above, and somebody who gets them.
- [ ] Two restores that worked, one of them by somebody who did not write this.
- [ ] A second factor for our own people.
- [ ] A load test at the size of the first year. There is none yet.
- [ ] The app built for the stores. Until now it runs in Expo Go.

## Known limits
- The worker is not covered by the row level security.
- A scoped query takes about 3 to 4 ms more than without, because the role is set in a transaction of its own (measured locally: 1.7 ms without, 5 ms with).
- Support access is for families. For a care home somebody has to look in the database.
- A care organization, and the company itself, cannot be deleted by its owner.
- One file can be 5 GB at most, so an export above that fails.
- A customer at the payment company is deleted there by hand.

## Production guidance
Do not deploy the local compose file unchanged. Use managed PostgreSQL, private S3 storage, managed Redis, secret manager, TLS ingress, separate worker scaling, database backups, object versioning, alerting, and EU-region providers. Use a real print partner only after validating their API, print specification, service-level agreement, data-processing terms and webhook security.
