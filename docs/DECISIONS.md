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

## ADR-008: SeaweedFS instead of MinIO for local storage
MinIO ended its community edition: its images are gone from Docker Hub and quay.io refuses them. SeaweedFS offers the same S3 API under an open-source licence and creates the private local bucket itself. It is for local development only; production uses managed S3 storage. Where the sprint prompts say MinIO, read the `storage` service.

## ADR-009: Liveness and readiness are separate
`/health` always answers 200 while the process runs and lists the dependency status. `/ready` answers 503 when PostgreSQL or Redis is down, so an outage takes an instance out of rotation without restarting it.

## ADR-010: Ochtendronde is the house style
The landing page, the app start screen and later the printed gazette share `packages/design`: one palette and one street illustration. The illustration uses flat colours without gradients, so it can be printed; the sunrise gradient belongs to the screens only. Tests check that text colours meet WCAG AA and that the illustration stays free of gradients.

## ADR-011: Access tokens point to a session in the database
An access token is a signed JWT of 15 minutes that carries only a session id. Each request reads the session and its user with one indexed query, so logging out, disabling an account or detecting a stolen token takes effect at once instead of after 15 minutes. Refresh tokens are random, stored as a hash and work once. A second use within 10 seconds is treated as a retry, because a phone can lose an answer and two tabs can refresh together; a later one ends the session. They need no signing secret, so `JWT_REFRESH_SECRET` is gone.

## ADR-012: The tenant comes from the membership
A `tenantId` in a URL only selects one of the caller's own active memberships. The guard loads that membership and the handlers work with it, never with the id from the request. Someone without a membership gets 404, a member without the permission gets 403. The role matrix is in `packages/domain`.

## ADR-013: The website keeps tokens on its server, the app in the keychain
The browser only talks to Next.js, which calls the API and stores both tokens in `httpOnly`, `SameSite=Lax` cookies. Scripts in the page can never read a token, and the API needs no CORS. `apps/web/proxy.ts` renews an expired session before a page renders. The app talks to the API directly, keeps the refresh token in the keychain of the device and the access token in memory. Both use the validation and Dutch texts of `packages/contracts`.

## ADR-014: De briefkaart is the design of the account screens
Forms are postcards and families are letterboxes. The stamp, postmark and airmail edge live in `packages/design` as SVG in flat palette colours, like the street of ADR-010, so the printed gazette can use the same drawings on its back page as a self-mailer. The printing itself comes with the PDF sprint.

## ADR-015: A family has its own members
Membership of an account (`tenant_memberships`) is about managing and paying, membership of a family (`family_members`) about reading and writing. Neither implies the other, so the owner of an account cannot read along in a family that did not invite them. A family account starts with one family of the same name; the migration did the same for accounts of Sprint 1 and made their members family members. The guard in `apps/api/src/families` finds the membership from a `familyId` or `recipientId`, and handlers work with that, as in ADR-012.

## ADR-016: Invitations are mailed during the request
The API sends the e-mail itself, after the transaction, and says in `emailSent` whether the mail server took it. A queue would have to keep the token of the link in Redis, while the database only holds its hash. The inviter sees at once that something went wrong and can send again. The token is in no API response: whoever has it received the e-mail, which is why accepting also verifies the address. `EmailProvider` has a mock for tests and SMTP for Mailpit and production.

## ADR-017: Edits carry the version they started from
`PATCH` of a family or recipient needs the `updatedAt` that was read, and answers 409 when the row changed since. Two relatives who correct the same address therefore cannot overwrite each other unnoticed.

## ADR-018: De straat is the design of the family screens
Every recipient is a house in the street of the family. `packages/design` draws 18 houses in flat colours and `houseIndex` derives one from the id of the recipient, so nothing is stored and someone keeps the same house on the website, in the app and later on paper. Neighbours can therefore look alike.

An invitation link holds the token in its path. The page sends `Referrer-Policy: no-referrer`, and while someone makes an account or signs in, the token waits for at most an hour in an `httpOnly` cookie. In the app the invitation screen itself stays open underneath. Opening a link never accepts it by itself, because mail scanners open links too.

## ADR-019: Access in a care organization follows the site
`tenant_memberships` says who works for an organization, `site_staff` where and with which role. Only owners and admins reach every site. The guards in `apps/api/src/organizations` load both on each request, so taking away a site works at once, and someone at site A gets the same 404 for a resident of site B as for a resident who does not exist. A resident is a row in `recipients` with an organization and a site instead of a family; check constraints in the database keep it that way and refuse a site of another organization.

## ADR-020: A link with a family needs two consents
The organization records who agreed on the side of the resident: the residents themselves or who represents them. It does not record why someone is represented, because that could say something about health. The family records its own consent: who, when, which version of the wording, and separately whether the organization may print. Without the second consent there is no active link, which the database enforces too.

The sprint pack linked by `familyId`. That would let an organization probe which families exist and link them unasked, so it writes to an e-mail address instead and the family chooses. Refusing needs no account. The scope `admin` of the original schema is not handed out, because the details of a resident stay with the organization. Ending a link never deletes the row: a family that returns gets a new one.

## ADR-021: Het grote huis is the design of the organization screens
Every resident is a window in the building of the organization. The light is on when a family writes, with one figure per family up to three; a window without a family is dark, and one that waits for an answer is dusky. The state is always written below the window as well. `packages/design` draws the roof and the five windows in flat colours, so the gazette of a resident can carry the same building on paper. In the street of a family a linked resident is a wall with a lit window, between the houses of ADR-018.

A family agrees on the page behind the e-mail link, with two boxes that both start empty: writing to the resident, and letting the organization print. A yes without an account waits in the same `httpOnly` cookie as a family invitation, now with the kind in front, until the family has answered. Saying no works without an account.

## ADR-022: Photos go straight to private storage and are remade
The API hands out a signed address for one `PUT` of an announced size and type, so large files never pass through it. Nothing about the file is believed: `complete` compares the size, the checksum and the first bytes, and the worker decodes the picture before it counts as `ready`. The worker writes three new files (480 and 1600 pixels as WebP, at most 5000 as JPEG for print) and then deletes the upload. That also drops the location and camera details that phones put in a photo. Viewing addresses last 10 to 20 minutes and stay the same within a 10-minute window, so a browser can cache the picture.

HEIC is decoded with `heic-decode` (libheif, LGPL-3.0, used as an unchanged dependency), because the ready-made builds of `sharp` leave it out. Its colour profile is not read: a wide-colour iPhone photo is treated as sRGB and can look slightly less vivid.

Outside production, when the storage address points to `localhost`, signed addresses use the host on which the client reached the API. A phone in the same network can then upload without extra settings.

## ADR-023: A message in an edition stays as it was printed
A draft is visible to its author alone; `submit` shows it to the family. Only the author changes the text, an admin can remove a message but not rewrite it. As soon as an edition with the message leaves the editing stage, changing and deleting answer 409, and archiving only takes it out of the feed. Deleting sets `deleted_at`, so a reference from an edition never breaks. How long deleted content is kept belongs to the retention schedule in `SECURITY.md`.

## ADR-024: De waslijn is the design of the messages
Every message hangs on a washing line, drafts lie in the laundry basket of their author. The rope, the peg and the basket are in `packages/design` in flat colours, so the gazette can hang the same messages on paper. The website draws three messages on a line and the app one and then two; with large letters every message gets its own line.

Website and app share the steps of an upload in `uploadPhoto` of `packages/contracts`: ask for an address, send, complete, and look until the photo is ready. Losing the connection on the way is not an error until two minutes have passed. The browser sends photos straight to the storage but asks the website for the rest, so tokens stay on the server (ADR-013). The app asks an iPhone for JPEG instead of HEIC, which keeps the colour profile that ADR-022 loses.

## ADR-025: The family chat belongs to the family
A family has one room, and `family_members` alone decides who is in it. `chat_room_members` only remembers how far someone read and whether an admin blocked them, so a row there never gives access.

Care staff cannot open it, whatever the scope of a link. With `content_and_chat` a family agreed that it might chat with a resident later. It did not agree that staff read what relatives say to each other. That needs a room of its own and a new wording of the consent. The chat is also never a source for the gazette: a photo belongs to a chat message or to a message for the gazette, never to both.

An admin sees a reported message as it was when it was reported, because the author can still change or delete it. The admin does not see who reported it, and never sees a report about their own message. When that leaves nobody, the answer to the reporter says so; a platform operator can take over once Sprint 10 has one.

## ADR-026: The chat is polled, by revision
One counter per room numbers every new, changed and deleted message. Taking a number locks the room until the message is stored, so numbers become visible in order and a screen that asks for everything after the last number it saw never misses one. A time stamp cannot promise that. When nothing happened, polling costs two small queries.

After each change the API publishes a `ChatEvent` on the Redis channel `chat-events`, with ids and the revision but never the words. Nothing listens yet. A WebSocket or SSE gateway and notifications can subscribe to it, and let the client fetch the change with its own access. An event that gets lost does no harm, because polling finds the change anyway.

## ADR-027: Over de straat is the design of the chat
Everyone leans out of a window: the others on the left, whoever is looking on the right. A light is on for what is new. Windows, houses and cobbles are in `packages/design` in flat colours, so the gazette can show its own messages in the same street. The chat itself is never printed.

Nobody chooses how they are drawn. The figure follows from the id of the account, just like the house of a recipient, and there are 48. Hair, hat and sweater differ and the skin is the same for all, so a drawing never claims something about a real person.

Website and app share `ChatFeed` in `packages/contracts`: what is loaded, what is new, when to ask again, and sending twice without saying it twice. It asks every three seconds, slows down to fifteen when it is quiet, and stops when nobody is looking. In the browser, reading goes through a route of the website, so tokens stay on the server (ADR-013) and a slow upload does not hold up new messages.

## ADR-028: A translation stands next to the message
A translation is a row of its own with the text it was made from, so the message is never touched and a later change to it shows as `outdated`. Every new attempt after a finished one is a new version; an approved text is therefore never replaced by a machine. `status` follows the work and `review_status` the words. A check constraint refuses `reviewed` and `approved` without a person and a time, so no code path can approve by itself.

Only a message that the family can see is translated, and only its text goes out: no names, no photos, no ids. What a provider answers is stored as it is, as plain text.

## ADR-029: Layout help has rules underneath
The AI may suggest four things: a template, a grouping of pages, the focus of a crop and a headline. Its answer is untrusted input: it must fit a strict schema, name only messages and photos of the run, and take a headline word for word from the message or from its approved translation. A provider can therefore not invent a fact. One wrong suggestion rejects the answer.

When every provider fails, the budget is spent or the account opted out, plain rules in `packages/domain` make the same four suggestions, so the screen always has something to show. The run says `rules` as its provider. Everything starts as `pending` and a check constraint refuses a decision without a person. The prompt has a version, stored with each run.

## ADR-030: One place calls providers
The worker calls every provider through `apps/worker/src/providers.ts`: the setting of the account first, then the budget of the month, a time limit, a second try, and the next provider in the list. Each call is a row in `provider_calls` with the purpose, the outcome, the cost and the time, never the words. That table is both the budget and the record of what left the product.

`external_ai_enabled` is on for a new account, because the sprint pack asks for a setting to turn it off. That is harmless as long as only the mock exists. Before a real provider is switched on, existing accounts have to be told first; see `SECURITY.md`. Production refuses the mock and accepts `none`.

When all attempts are used up, the row ends on `failed` with a reason, and asking again tries again. Every hour the worker also releases work that Redis lost.

## ADR-031: Het straatnaambord is the design of translations and layout help
Every text is an enamel street sign on a wall. Blue with four screws is what someone wrote or approved; yellow, a little crooked and on one screw, is what software made and may still come down. Colour is never the only sign: each one says who made it and what it waits for. Layout suggestions are yellow signposts on the pavement. Colours and screws are in `packages/design`, flat, so an approved translation can hang as the same blue sign in the printed gazette, with the original below it. An unapproved one is never printed.

Two ways lead to the signs. "Krant klaarmaken" at a house is for whoever composes the gazette and adds the layout. "Vertalingen" at the washing line is for everyone who reads along, because an author may translate and approve their own message without seeing any address.

The preview shows photos and the headline, and lines instead of words, so nobody takes it for the final page. A page that waits for the worker asks again after one second and then ever more slowly, up to fifteen seconds.

## ADR-032: Every version of an edition is a row
Composing copies everything an edition says into `content_snapshot`: the texts, the approved translations, the names, the sizes of the photos and the accepted layout suggestions. The worker adds `layout_snapshot`, with the place of every line and photo. A trigger refuses any later change to either. Composing again, or reopening after approval, therefore makes a new row with the next `version` in the same `series_id`, and `cancelled` marks the one it replaces. What was delivered stays `delivered`.

One recipient has at most one open edition of a type for the same days; an index guarantees it. Each recipient gets an edition of their own, because language, name and translations differ.

A message is frozen while an approved edition holds it. Before approval a change is allowed, and then the edition has to be composed again before anybody can approve it. Photos of an edition are in `edition_media`, so the hourly clean-up leaves them alone.

## ADR-033: Our own engine decides the layout, the browser only draws
`packages/publication` measures text with the widths from the font files and puts every line on a place in millimetres. The same content, template and print specification always give the same pages, on every computer. A browser that breaks lines itself would give other pages after an update. Templates are code with a name and a version, which an edition remembers; changing a measure means a new version. The table `publication_templates` stays empty until accounts can have templates of their own.

The worker draws the pages in Chromium through Playwright: one browser per edition, no scripts of the page, no network. It gets only our fonts and the photos of that edition. Text is always escaped. pdf-lib then writes the trim and bleed boxes and checks the number of pages, their size and the fonts.

The digital edition is the approved preview, byte for byte. The print file shows the same pages with bleed and photos at 300 dpi. Each file is stored once, with its SHA-256 and a report, under a key of its own per attempt. The colours are sRGB and no file is checked against PDF/X, so the report says `pdfStandard: null`.

Sizes and margins come from `printSpecFor(provider, type)`, chosen with `PRINT_PROVIDER`. They are placeholders until a print partner supplies its own.

## ADR-034: The worker has an image of its own
It needs Chromium in the version that belongs to `playwright-core`, so it starts from the Playwright image of Microsoft. That image is large, and the API stays small without it. Outside Docker, `pnpm browser:install` downloads the same browser. Publication has a queue of its own that makes one edition at a time, so a large yearbook does not hold up photos or translations.

## ADR-035: De krantenkiosk is the design of gazettes and yearbooks
Chosen out of five designs on 2027-01-02. Gazettes hang on pegs below a striped awning, on the website, in the app, on paper and on the cover of a yearbook.
- The drawings are functions in `packages/design`, and the print template, the website and the app all use them.
- The print template is called `kiosk`. It replaces `basis`, which only existed during development. Editions that were composed with `basis` keep their files. What was not rendered yet has to be composed again.
- Words on the screens live in `packages/contracts/src/edition-forms.ts`, so the website and the app say the same.
- The app offers whole months and years. Other days are for the website.
- Everyone in the family sees the kiosk. Who only reads finds approved editions there, because the API leaves out the rest.

## ADR-036: A print order is a parcel that only moves forward
An order is for one edition and one recipient, and holds a copy of the address. Its steps are the same for every printer. News can come twice, late or out of order, so a step back is ignored and a skipped step is fine. Every change locks the edition first, because the edition shows how far its furthest order is.

Three things stop a double parcel. The `Idempotency-Key` of the client gives the same order for the same wish. An index allows one open order per edition and recipient, for two relatives with the same idea. And each hand-over to a printer has a reference, `<order>-<submission>`: trying again after silence uses the same reference, and only a refusal or another printer gets a new one.

`failed` is the dead letter: nothing happens until a person retries or moves the order. Redis may lose a job; the database is the truth, and the worker finds waiting orders every minute.

## ADR-037: Printers are adapters, and ours is one of them
`mock`, `in_house` and `external` implement one interface in `packages/integrations`. People report for `in_house` on the production board; `external` is asked every quarter of an hour and sends signed messages. No partner is chosen, so `external` speaks an agreement of our own. A real partner gets a class of its own and keeps the rest.

`quote` of the sprint pack is left out until Sprint 9, when something has a price. Tracking is part of the order, so there is no separate list of shipments.

The board belongs to a tenant of type `platform`, which the API never creates.

## ADR-038: Het perron is the design of printing and delivery
Chosen out of five designs on 2027-01-02. A gazette on paper is a passenger: you buy a ticket, a train takes it past four signs, and it stops at the letterbox.
- The drawings are in `packages/design/src/platform.ts`. The website, the app and the address sheet all use them.
- The page of an edition on the website, `/families/{familyId}/kiosk/{editionId}`, is both the order form and the place to follow an order. `bestelling` picks one of several. The mail about an order links to it.
- The address sheet is a PDF in the package for our own printer, in the language of whoever gets the gazette. It takes the place of a text file. `packages/publication` makes the page and the worker draws it, in the same closed browser as a gazette, so making a package needs that browser.
- The production board `/drukkerij` is on the website only. Anyone else gets a 404, as the API gives.
- "Grote letters" shows the words of the edition without its pages. They come from the immutable snapshot, so they say what was printed.
- An order form makes its key once and keeps it until there is an order. Sending it again after a lost answer therefore gives the same order.

## ADR-039: We keep the calendar of a subscription, the payment company takes the money
Mollie has subscriptions of its own. We do not use them: plan, period, grace and proration are our rules, and two calendars would sooner or later disagree. A first payment gives a mandate, and the worker charges it at the end of each period. Another payment company then only has to take a payment, charge a customer again, and say how a payment is. That is the whole `PaymentProvider`.

Everything that we hear goes through `settlePayment` in `packages/database`, from the API and the worker alike. It locks the family, then the payment, and only lets a payment move forward. A subscription exists from the first payment that succeeded; there is no row for somebody who looked and left.

A message of Mollie has no signature, and its documentation says to fetch the payment. So no message is believed, whoever sent it, and a signature is not asked. The worker asks about open payments every minute, so a lost message is no problem either.

## ADR-040: More is for now, less is for later
A larger plan starts at once and is paid without the unused part of the old one. A smaller plan starts when the period ends. So nobody ever has money with us that has to go back, and there is no wallet. `docs/BILLING.md` has the details and the list of what a lawyer and an accountant have to look at.

## ADR-041: Limits belong to a list in code, and are checked where something is made
`packages/config/src/plans.ts` is the list, and `PLANS_FILE` replaces it. A table with plans would need screens, rights and a history before it is safer than a file in review. `EntitlementService` is the only place that compares; each check locks the family first, so two requests cannot both take the last place. It answers 402, which nothing else uses, so a screen can offer a larger plan instead of an error. `IMAGES_PER_MESSAGE` is gone.

A family without a subscription has the free limits. That includes every family that existed before this sprint.

## ADR-042: The code of a present can be made again, and is stored nowhere
People lose paper, so the buyer has to be able to print a voucher twice. A random code would then have to be stored. Instead the code is an HMAC of the id of the present with `GIFT_CODE_SECRET`, and the database has its SHA-256 to find it by. Who steals the database has no codes, and who steals the secret has no ids. The price is that the secret cannot change while codes are out.

The code is typed over from paper: 16 signs without I, L, O and U, in groups of four, and small letters, spaces and an O for a 0 are forgiven. That is 80 bits, with a limit on attempts. In a mail it stands behind the `#` of a link, which browsers do not send to a server.

## ADR-043: De moestuin is the design of plans and presents
Chosen out of five designs on 2027-01-02. A plan is a plant: a radish, a tomato plant, a sunflower, and a sprout for a family without one. A present is a packet of seeds.
- The drawings are in `packages/design/src/garden.ts`, for the website, the app and the voucher on paper. `plantOf` picks the plant by the place of a plan in the list, so other plans need no new drawing.
- What a card says about a plan is made from its entitlements. Nobody has to keep a text about limits next to the limits themselves.
- Each plan shows what it costs this family now, from the API's quote, before the button. The payment company shows the amount again.
- The voucher and the receipt are pages with a print style, one sheet of A4. Nobody has to wait for a file, and the code of a present stays out of the storage.
- Somebody without an account can look at a present and start to give one. What they wanted waits for an hour in a cookie that scripts cannot read, as an invitation does, and they go on with it after signing in. The code in a mail stands behind the `#`; the page takes it out of the address and posts it.
- The app shows the plan, stops it, and unpacks a present. Choosing and paying opens the website, because the app stores have rules of their own about that. Receipts open there too.
- The key of a payment belongs to the button. It changes only after the API refused, so a lost answer never gives a second payment.

## ADR-044: Running the platform is a job of its own, and looking at a family is an exception
An owner or admin of the `platform` tenant sees lists: who, how many, in which state. An editor there is the printing house and sees orders only, as before. The lists show no word that a family wrote, and hide most of an e-mail address. Searching works with the whole address, because with a part of it the rest could be guessed letter by letter.

More than that needs support access: one family, one reason, at most four hours. It is a row that the database refuses to change, except to end it. It gives no membership, so every route of the family stays closed; it opens one page that only reads. The family is told at once, because a log that only we can read protects nobody but us.

There is no "log in as this customer". It would put words in somebody's mouth, and open the chat.

## ADR-045: The database checks the family once more
Every query names its family, and tests prove it for the routes that exist. One forgotten condition in a new one would still show a family to a stranger. So once a guard has found the access, `withScope` runs each query of that request as the role `fgos_scoped`, with the tenant and family as settings of the transaction. Policies on every table with family content hide the rest.
- It is a second lock and not the first. The guards and conditions stay.
- The role is taken per transaction, so a connection goes back to the pool as it was.
- The side effect is a transaction around each single query, about 3 to 4 ms. Setting it once per request would hold a connection for the whole request, also while it waits for the storage or for a mail.
- Both sides of a link between a resident and a family can read what they share, through functions that run as the owner.
- What works for everybody runs as the owner: signing in, invitations, the admin pages, webhooks and the worker. A separate role for the worker would need rights on everything anyway.
- `createMany` writes the audit log, because `create` reads its row back, and the scope may not see the log of the other side.

## ADR-046: Deleting a person empties the row and keeps the gazettes
Messages, editions and payments point to people. Deleting the row would take along what belongs to others. So the row stays without a name, an address or a password, and the database checks that it is empty. Approved gazettes keep their words and the name under them: they are printed, and never change.

An account with nobody else in it goes completely. With others in it, somebody has to be in charge first, and the answer says where. Thirty days lie in between, because a family paper is not something to lose in an angry minute, and because whoever finds an unlocked phone could ask for it. That period also makes restoring a backup safe: the request is in it.

The worker does it in one transaction and removes the files before the commit. When the storage fails, nothing is deleted and the next round tries again.

The ZIP of an export is written to disk and sent from there, so the photos of ten years do not have to fit in memory.

## ADR-047: Metrics are pulled, and the worker has a small server for them
Prometheus text is what every hosting company reads, and it needs no agent or account. The worker had no port at all, so nothing could tell whether it was alive. It now answers three addresses with the HTTP server of Node. Counts that are in the database or Redis are counted when somebody looks, and not kept twice.

## ADR-048: De sleutelkast is the design of running the platform and of somebody's own data
Chosen out of five designs on 2027-01-02. Every part of the platform is a key on a hook with a paper tag. Looking along with a family is borrowing its key, and the reason is written on the tag that the family reads.
- The drawings are in `packages/design/src/keys.ts`, for the website, the app and the sheet on paper.
- All lists of the office share one shape: a title, facts, and a state only when it is not the usual. `admin-forms.ts` turns what the API says into it, and shows a status that it does not know as it is.
- The office is on the website only. An outsider gets the same "nothing is here" as for an address that does not exist, and somebody of the printing house too.
- The way to one family always goes past the form with the reason. There is no list of borrowed keys to slip through: an ended one shows that it ended, and only who borrowed it can open it.
- The app asks for a copy of the data and opens the website to fetch it. A ZIP is hard to use on a phone, and the address of the file then stays out of the app.
- The ZIP has a page of plain HTML without scripts next to the JSON. People get something they can read, also when we no longer exist.
- `journey.spec.ts` walks from a new account to a delivered gazette and a present, in the browser only. The other specs test one part each and may prepare things through the API.

## ADR-049: The photo is kept as it was sent, without what it hides
Changes ADR-022, which kept no more than 5000 pixels. Wietse asked on 2027-01-02 to keep photos in the highest possible quality. Next to the three versions that are shown and printed, `media/{id}/original` now holds the photo in full size:
- A JPEG keeps its compressed picture byte for byte. Only the parts around it change: the place, the camera, the comments and hidden second pictures are cut out; the colour profile and the way up stay. Nothing is compressed again.
- PNG and HEIC become a PNG without loss. For HEIC that is larger than what was sent, but everything can open it, and the worker needs the slow decoder only once.
- The gazette for the printer now has its photos at JPEG quality 95 instead of 86.

No address is ever given out for the original. It is there for editing, for the copy of somebody's own data, and for larger paper later. Photos from before this change were deleted in full size at the time; for those the print version is the best there is.

## ADR-050: An edited photo is a photo of its own
Editing makes a new row in `media_assets` with `source_media_id` and the settings in `edit`. It always starts from the original, so changing one's mind ten times costs no quality, and putting everything back gives the original itself.
- The id of a photo keeps meaning the same pixels for ever. Nothing in a cache, a preview or an approved gazette can change under it, and the rules for changing a message (ADR-023) hold for photos without an exception.
- Only who sent the photo can edit it or see what was cut off. For the family a cut photo is simply the photo.
- The original stays as long as an edited photo in a message needs it. Once only a gazette holds the edited one, the clean-up of every hour lets the original go.
- The settings are few on purpose: turn, cut, brightness, contrast, colour. Light and colour are one matrix in `packages/contracts/src/photo-edit.ts`, so the website, the app and the worker all show the same thing.

## ADR-051: De donkere kamer is the design of editing a photo
Chosen out of five designs on 2027-01-02. The photo hangs in a darkroom while it is cut and lit, over the message that is being written, so nothing of that message gets lost.
- `packages/contracts/src/photo-crop.ts` has all that a crop can do, without a screen. Website and app only bring the finger or the arrow keys.
- On the website the colours are an SVG filter, because the filters of CSS round in between and would show something else than the printer gives.
- The app draws the photo with Skia (`@shopify/react-native-skia`, part of Expo Go). `react-native-svg` has the same filter, but on an iPhone it works in another colour space, and then the screen shows other light than the paper. Skia makes the app some megabytes larger.
- The gazette gets a page "Vers ontwikkeld": the first page after the front on which every message has a photo. It is version 2 of the template `kiosk`. Editions that exist keep version 1, and which message is on which page does not change. Yearbooks do not have the page, because there every page belongs to a chapter.

## ADR-052: Visitors are counted by ourselves, and only after a yes
Wietse asked for numbers about the website with a cookie. They come from our own tables and not from a company for statistics: no script of others runs next to the photos of a family, and no processor is added.
- The page is a name out of a fixed list. An address would hold the id of a family.
- A visitor is not linked to an account. The first half of the way, from a visit to an account, is counted with the cookie. The second half, from an account to a gazette, is counted from the accounts themselves, which needs no cookie and includes the app. They stand next to each other and are never divided by each other, because one misses who said no.
- How many people say no is a bare number per day. Without it nobody knows how much the rest leaves out.
- Use and money are asked from the tables of messages, gazettes and payments when somebody looks. Kept totals would be a second truth. Years of data will make that slow, and then a table per day can take over.
- Numbers for machines stay in Prometheus (ADR-047). Only answers of 500 are counted here as well, because the month report shows them.

## ADR-053: A closing day is an agreement and not a lock
A gazette had no moment on which it closes: somebody makes it over a period. A reminder needs one, so a family has a day of the month, the last one unless it chooses another. Nothing is refused after it, because a late photo of a birth has to get in. It lives with the family and not with an edition, because the reminder comes before anybody started one.

The worker writes down who it reminds before it sends the mail, and takes that back when the mail is refused. When it stops in between, somebody misses a mail. Twice the same mail is worse.

## ADR-054: Birthdays are copied into the edition
A calendar of a family, apart from members and recipients, because most birthdays are of people who are neither, such as a baby. The year is optional. An edition copies them with the messages (ADR-003), so a correction later changes no gazette that exists. A stored snapshot without birthdays reads as one with none. ADR-055 has the page that shows them.

## ADR-055: De bakkerij is the design of numbers and birthdays
Wietse chose it out of five. A loaf per week is the number of visitors, the question about the cookie is a tin, and every birthday is a cake with a candle per year, up to eight. The forgotten password and the confirmed address keep De briefkaart, because they stand next to logging in.
- In the gazette it is a page of its own, the last one before the letterbox. It is version 3 of the template, so a proof made before it stays as it was. A yearbook has no such page: its birthdays are over.
- The month report is a page of the website that the browser prints on one A4. What falls off that sheet is gone without a warning, so a test measures it.
- Yes and no to the cookie are two buttons of the same size and colour. Our own pages, De sleutelkast and De drukkerij, are not counted.
- The app asks for no cookie and counts no visit. Choosing a new password is on the website, because that is where the link in the mail leads.
- Photos change places with two arrows and not by dragging, which also works with a keyboard and a screen reader.

## ADR-056: De voordeur is the design of contact, rules and privacy
Wietse asked for a contact page, a legal page and a privacy page, and chose De voordeur out of five on 2027-01-02. Somebody rings one of the bells to ask something, the rules hang on an enamel sign, and the curtains are closed for privacy.
- A question is a mail to us and nothing else. It is in no table, so there is nothing to keep, export or delete. When the mail cannot be sent, the page says so and keeps what was written.
- The company comes from `SELLER_*` and `CONTACT_*`. What is not filled in shows on the website as a yellow gap, because a law asks for it and somebody has to see that it is missing. On paper a gap is never printed: the page then sends the reader to the family.
- The texts are in `apps/web/lib/legal-texts.ts`, and both pages say that they are a draft until a lawyer has read them.
- The app opens the three pages of the website, so there is one text.
- The gazette ends with a page about who made it. It is version 4 of the template `kiosk`, so a proof from before stays as it was. The company is copied into the edition like the birthdays (ADR-054). Pages to write on come before it, because it is the back of the gazette. A gazette with an even number of pages therefore gets two pages more. A yearbook has no such page.

## ADR-057: De scheurkalender is the design of withdrawing, and nobody is refused
The law asks for a button with which a consumer withdraws online. Wietse chose De scheurkalender out of five on 2027-01-02: a calendar with fourteen leaves, of which the days that passed are torn off.
- Sending the form is what counts for the law. So the API keeps every complete form and confirms it, and finding the payment only decides who does the rest: the worker or a person. A form that says "not found" would be a refusal that we have no right to.
- It asks to sign in, which Wietse decided on 2027-01-02; the first version did not. Everybody who buys has an account, and now nobody can withdraw for somebody else. The law wants the button to be easy to reach and we could not confirm that this is allowed, so a lawyer has to (see BILLING.md). Who cannot sign in is pointed to the form on paper and the contact page. Going back means making `POST /withdrawals` public again and looking for the address of who paid.
- The whole amount goes back, also after a gazette was printed. Wietse was told and did not object. It keeps the rule one sentence long.
- A payment keeps how the subscription was before it (`replaced`), so undoing it puts back exactly that. Working it out afterwards from the payments would be a second truth. When something was bought on top since, the software does not guess.
- The subscription is undone in the transaction that keeps the withdrawal. The money and the mail follow from the worker, because both can fail and both have to be tried again. A refund is always the whole payment, so the payment company itself refuses a second one.
- The words "Hier de overeenkomst herroepen" and "Herroeping bevestigen" are those of the law and are in `packages/contracts/src/withdrawals.ts`.
- The form on paper leaves a line to write on when the company is not filled in yet.

## ADR-058: De fotomuur is the design of a page, and a photo is never cut
Wietse asked for a layout that makes itself, with photos shown whole, and chose De fotomuur out of five on 2027-01-02: every page is a papered wall with the photos in frames. The front page and the last pages keep their own design.
- The frame takes the shape of the photo and not the other way round. A page is a tree of rows and columns. Every branch has a height that is a fixed multiple of its width plus what the captions need, so one sum makes all edges meet with each photo in its own shape. There is no chance in it: the same content gives the same page (ADR-033).
- The engine tries the arrangements that suit the number of messages (`wall`, `mixed`, `down`, `large`, `reading`) and takes the one that fills the paper best without a tiny photo. Long stories get a page to read on. A very wide or very narrow photo leaves more wall around it, because the alternative is cutting.
- It is version 5 of the template `kiosk` for gazettes and version 2 for yearbooks. Older proofs keep their version. Only the edit that somebody makes in the darkroom still cuts a photo (ADR-051).
- The page "Vers ontwikkeld" of ADR-051 is gone from new gazettes: the wall does what it was for. Rules no longer suggest a crop (ADR-029), and a crop that was accepted before is ignored.

## ADR-059: Another arrangement is a new version of the same snapshot
Wietse chose "automatic, and I can switch". A choice is kept in the content snapshot with the ids of the messages on that page, and not with a page number, so it stays with its photos when a page comes in front of it.
- Switching copies the frozen content and composes it again. A message that changed in the meantime does not slip in, and the edition still says that it is outdated.
- The pages are cut up before the choices are looked at, so a choice can never move a message to another page.
- Composing again takes the choices along. One whose page no longer has the same messages has no effect.
- The screens show a sketch: the shapes, words and measures of the real page, as SVG on the website and in the app. It comes from the engine, so what is chosen is what gets printed, and no PDF is made for an arrangement that nobody takes.

## ADR-060: De beiaard is the design of notifications, and the phone plans what it can
Wietse asked for notifications on the phone and chose De beiaard out of five on 2027-01-02: a belfry in which every kind of news has a bell of its own.
- A phone plans two kinds by itself: a gazette that closes, and birthdays. That works without a server that sends, in Expo Go as well, and nothing leaves the phone. The plan is made again when the app opens and after something changes. The words have to be true when the app stayed closed, so they say nothing about what the family did.
- The other three (a message on the line, the chat, a gazette that is ready or on its way) come from the worker. Expo Go cannot receive those; it takes an app of our own and an Apple developer account. Until then `PUSH_PROVIDER=mock`, and the app says which bells ring.
- A notification holds names and never a text that somebody wrote, because it is on a locked screen and passes through Expo and Apple or Google. The chat is off until somebody turns it on.
- It is silent between 21 and 8 hours for the family. What happened then is told in the morning, in one notification for each kind.
- We ask first and the phone asks after that, because a phone asks it once. "Nu even niet" is never asked again; the page stays where it is.
- The address of a phone hangs on its session, so signing out is enough to stop it.
- What was told is remembered by what it was about, and written down before it is sent. After a failure somebody may miss a ring, and never hears one twice.
- On paper it is the page "Luister wat eraan komt", for who has no phone: the next birthdays, the day on which the next gazette closes, and lines to write on. It is version 6 of the template `kiosk` for gazettes. The closing day is copied into the edition (ADR-054). A yearbook looks back and has no such page.
