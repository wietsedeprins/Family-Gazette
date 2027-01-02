# Security and Privacy Checklist

## Required before production
- [ ] Threat model and abuse cases documented.
- [ ] GDPR records of processing, privacy notice and processor agreements reviewed.
- [ ] DPIA screening for care/resident use completed.
- [ ] EU data residency confirmed for database, storage, backups and AI/translation providers.
- [ ] No customer content used to train provider models.
- [x] Passwords hashed with Argon2id.
- [x] Refresh token rotation and revocation.
- [ ] MFA for organization and platform admins.
- [x] Tenant and family authorization tests.
- [x] PostgreSQL RLS policies enabled and tested. (For requests of the API about an account or a family, see ADR-045. The worker works for everybody and has no such net.)
- [x] Signed object URLs expire quickly; buckets remain private. (Private bucket in production: see `OPERATIONS.md`.)
- [ ] Upload validation and malware scanning. (Size, type, checksum and decoding are checked and every photo that is shown is remade, see ADR-022 and ADR-049; malware scanning open.)
- [x] Webhook signatures, timestamp tolerance and replay protection. (Printers sign. A message about a payment is never believed, see ADR-039.)
- [ ] Rate limiting and bot protection. (Rate limits on sign-in, registration, invitations, uploads, chat, payments and codes of presents done; bot protection open.)
- [x] E-mail address verification. (Nobody is stopped without it, so registration still reveals whether an address has an account.)
- [x] Audit logs for admin access, exports, deletion and role changes.
- [x] Data export, correction and deletion workflows. (See `PRIVACY.md`. Changing an e-mail address is open.)
- [ ] Backup encryption and restore test. (Restoring is tested by `scripts/check-backup.sh`, also in CI; encryption is a setting of the production database.)
- [ ] Incident response and breach notification playbook.
- [ ] Retention schedules for content, chat, billing, documents and logs. (All but billing, see `PRIVACY.md`.)
- [ ] Accessibility review (WCAG 2.2 AA target). (The browser tests run axe and look for overflow at 320, 800 and 1440 pixels; the contrast of every pair of colours has a unit test. A review with a screen reader and by people who need one is open, and so is the app.)
- [ ] Penetration test before broad public launch.

## The database keeps families apart as well
- Once a guard knows which account or family a request is about, every query runs as the role `fgos_scoped`, for which PostgreSQL hides all other rows. A query that forgets its condition finds nothing of others. See ADR-045.
- That role cannot read sessions, tokens or requests about data, and cannot change or delete a line of the audit log.
- A new table with a column such as `family_id` and no policy makes `apps/api/test/scope.e2e.test.ts` fail.
- Outside it: signing in, invitations, the admin pages, webhooks and the worker.

## Links that we mail
- A link for a new password or to confirm an address holds 256 random bits. Only a hash is stored, it works once, and it stands behind the `#`, so it is in no log of a web server.
- Asking a new password gives the same answer with and without an account, and the mail leaves after the answer, so the time does not tell either.
- A new password ends every session and all other links, and a mail says that it happened.

## Our own people
- Only an owner or admin of the tenant of type `platform` sees the admin pages. An editor there sees the orders to print and nothing else. To everybody else the pages do not exist.
- There is no second factor yet. Until there is, give these accounts long passwords of their own and keep them few. Production should put the admin pages behind a network of the company as well.
- Looking along with a family needs a reason, ends by itself and is told to the family. See `PRIVACY.md`.

## Metrics and logs
- `/metrics` of the API and the worker needs `METRICS_TOKEN`, and is not there without it. Labels are routes, queues and states, never an id or a name.
- A log line of the worker has the correlation id of the request that asked for the work. Errors are logged by kind, never by text.

## Family chat
- Only active members of the family, checked on every request; see ADR-025.
- Words of the chat are in no log, no audit row and no event. The audit log records deleting, reporting, settling a report and blocking, with ids only.
- A report keeps a copy of the reported words. Deleted messages and settled reports go after `RETENTION_DELETED_DAYS`.

## Translation and layout help
- Only mock providers exist, and they send nothing. Before the first real one:
  - [ ] Processor agreement, EU region and no training on content, in writing.
  - [ ] Privacy notice updated and every existing account told, with the setting explained. It is on by default.
  - [ ] Budget and time limit chosen for its price and speed.
- `external_ai_enabled` is read again right before each call, so turning it off also stops work that is already queued.
- A translation sends the text of one message. Layout help sends texts and the sizes of photos, without names, and never a photo.
- `provider_calls` and the audit log hold ids, costs and outcomes, never words.

## Editions
- Files are private and only reachable through a signed address, given after the membership is checked. No address goes into a log.
- What a family wrote is untrusted in the worker too: it is escaped, and the browser that draws it runs no scripts and has no network. It starts without the sandbox of Chromium, so the worker container is the boundary: do not give it more access than it needs.
- The audit log records creating, composing, approving, cancelling and reopening, with ids only.
- A snapshot holds names and texts. Deleting an account deletes its editions and their files.
- A care organization does not see the editions that a family makes for a resident.

## Printing
- An order keeps a copy of a name and an address. The database refuses any change to it, and it goes when the family goes.
- The production board shows a number and a city. Who needs the address opens the package, and that is in the audit log. Packages are deleted after delivery or cancellation.
- A printing house gets the name, the address, the number of copies and a signed address of one file. Before the first real one:
  - [ ] Processor agreement, EU region and a term for deleting files and addresses, in writing.
  - [ ] Its real sizes, its API and its signature checked against the adapter.
- Messages of a printer are believed only with a fresh signature over the exact bytes. They name a hand-over, so a printer cannot touch an order of another one.
- The mail about an order has the name of the recipient and no address. Someone who left the family gets none.

## Payments and presents
- Card and bank numbers are typed on the page of the payment company and never reach us. A test checks that the database has no column for them.
- The payment company gets a name, an e-mail address, an amount and the name of the plan. Before the first real one: see the list in `BILLING.md`.
- Only the owner and admins of an account see its payments. Who bought a present sees that payment, and nobody in the family that got it does.
- Errors of the payment company are logged by kind, never by text, because the text can hold a name.
- The code of a present is in no row, no log and no address of a page. See ADR-042.
- While somebody signs in, the code of a present is in a cookie that scripts cannot read, for an hour. Pages about payments and presents send no referrer and ask not to be indexed.
- The page of the pretended payment company asks for no account, as a real one does. It does not exist in production.

## Care organization boundary
Care staff only see residents assigned to their organization/site. A family link is explicit and revocable. Do not expose clinical records or medical details; the product is a family communication/publishing tool, not an electronic health record.

- Site assignments, resident consent and family consent are checked on every request; see ADR-019 and ADR-020.
- A resident has a name, a site, a room, a language and a way of delivery, and nothing else. `packages/contracts/src/organizations.test.ts` lists the fields: a new one is a privacy decision.
- Adding, changing and archiving residents, and every step of a link, is in the audit log of the organization. Consent, changes and the end of a link are also in that of the family. The log holds ids, never names or addresses.
