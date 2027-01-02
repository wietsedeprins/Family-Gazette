# Family Gazette

A family newspaper that everyone writes: relatives send in photos and messages, and the
recipient gets a printed or digital gazette. The full specification is in [`docs/`](docs) and the
sprint prompts are in [`prompts/`](prompts).

## Start locally

You need Docker with Compose v2, Node.js 22.12 or newer, and pnpm 10 (`corepack enable`).

```sh
cp .env.example .env
pnpm install
pnpm infra:up      # PostgreSQL, Redis, file storage and Mailpit
pnpm db:migrate
pnpm db:seed
pnpm browser:install  # once: the browser that makes the PDFs
pnpm dev           # API, worker and web
```

| Service       | URL                                 |
| ------------- | ----------------------------------- |
| Web           | http://localhost:3000               |
| API health    | http://localhost:3001/api/v1/health |
| API readiness | http://localhost:3001/api/v1/ready  |
| Worker        | http://localhost:3002/ready         |
| S3 storage    | http://localhost:9000               |
| Mailpit       | http://localhost:8025               |

The seed creates demo accounts for local use, all with the password `ochtendronde-demo`:

| E-mail               | Role                                                 |
| -------------------- | ---------------------------------------------------- |
| `lotte@demo.local`   | admin of Familie Peeters, staff at the site Lindehof |
| `karim@demo.local`   | editor in Familie Peeters                            |
| `jeanne@demo.local`  | reader in Familie Peeters                            |
| `sofie@demo.local`   | owner of Huize Linde, a care organization            |
| `amir@demo.local`    | manager of the site Ter Beke in Huize Linde          |
| `beheer@demo.local`  | runs the platform                                    |
| `drukker@demo.local` | prints for Family Gazette itself                     |
| `weg@demo.local`     | disabled, cannot sign in                             |

Familie Peeters has three recipients: one on paper, one digital, and one both. Invitations arrive in
Mailpit, at http://localhost:8025.

The family also has a few messages and a draft of Lotte, without photos. Photos that you add are kept
in the local storage and need the worker, which `pnpm dev` starts. See
[`docs/OPERATIONS.md`](docs/OPERATIONS.md#photos).

Huize Linde has two sites, Lindehof with four residents and Ter Beke with two. Familie Peeters is
linked to Jeanne Peeters in Lindehof.

To try the API: `curl -X POST localhost:3001/api/v1/auth/login -H 'content-type: application/json' -d '{"email":"lotte@demo.local","password":"ochtendronde-demo"}'`

The mobile app starts separately: `pnpm dev:mobile`. Scan the QR code with Expo Go for SDK 58 on a phone
in the same Wi-Fi network. The app calls the API on that same computer at port 3001, so keep `pnpm dev`
running. `EXPO_PUBLIC_API_URL` in `apps/mobile/.env.local` points the app to another API, and `EXPO_PUBLIC_WEB_URL` to another website.

Screens, in both website and app: create an account, sign in, your families, the street of a family
with everyone who gets the gazette, adding and changing an address, inviting someone, and answering
an invitation. Changing roles, renaming, pausing and closing a family, and bringing back an archived
address are on the website only.

From the street, a button leads to the washing line with the messages of the family. Website and app
show them, older ones included, and let you write one with photos, keep it as a draft in your laundry
basket, change it, take it off the line, hang it back and delete it.

"Bewerk" below a photo opens the darkroom: cut it, turn it, and set the light, contrast and colour. The
photo as it was sent is kept in full size, and "Zet alles terug" brings it back. Website and app do the same.

The arrows below a photo move it to an earlier or later place in the message.

"Wie is er jarig?" on the street opens the calendar of the family. Who is in it gets a cake on the last
page of the gazette. It also says when the gazette closes, and turns the reminder by mail on or off. An
admin chooses the closing day under the settings of the family, on the website only.

The app asks once whether it may ring. "Waarvoor luiden we?" shows a belfry with a bell for each kind of
news, to turn on or off, and "Laat de klok eens horen" rings one. On an iPhone with Expo Go the phone
rings for birthdays and before a gazette closes; the other three need an app of our own (see
"Notifications on phones" in `docs/OPERATIONS.md`). On paper it is the page "Luister wat eraan komt".

Another button leads to the private chat of the family, "Over de straat", with the number of new
messages. Website and app look for new messages every few seconds while the chat is open. Both let you
send a photo, change or delete your own message, and report one of someone else. An admin of the family
settles reports and decides who may write. As Lotte you find two unread messages from Karim.

Each house in the street has "Krant klaarmaken". There you read the translations for that reader, screw
on what is right, and say yes or no to suggestions for the layout. "Vertalingen" at the washing line
shows the same signs for every language, also to whoever only writes along. Yellow is temporary, blue
is approved. The translations are made by a mock that puts `[fr-BE]` in front; no real provider is
connected yet. As Lotte you find one of each at Opa Marcel's. Choosing your own dates is on the website
only.

At the kiosk ("Naar de kiosk", or "Gazetten" at a house) hang the gazettes and yearbooks. Make one of a
month or a year, leaf through the proof, see what was checked, and approve it. Then the whole family can
read it there and open the PDF. Residents of a care organization get theirs in the same way. Website and
app do the same; free dates are on the website only. The PDFs need `pnpm browser:install` once; see
[`docs/OPERATIONS.md`](docs/OPERATIONS.md#gazettes-and-yearbooks).

The gazette arranges its own pages and never cuts anything off a photo: each one hangs whole, in a frame
of its own shape. Below a page of the proof, "Wissel de indeling" shows the other ways in which the same
photos fit. Choosing one changes that page and nothing else.

A finished gazette can be read in large letters, and "Laat afdrukken" puts it on the platform: pick for
whom and how many, and follow the order to the letterbox. Locally a mock printer delivers in four
minutes, and its e-mails are in Mailpit. With `PRINT_PROVIDER=in_house` in `.env` you print it yourself:
log in on the website as `drukker@demo.local` and open "De drukkerij" for the board, the package with
the PDF and the address sheet, and the next step of every order. The board is on the website only.

What a family can do depends on its plan: recipients, photos, messages, yearbooks and copies on paper.
Familie Peeters has the largest one; a family that you make yourself starts with the free limits.
Plans, payments and presents: `/abonnementen` has the prices, "Jullie abonnement" on the street of a
family has its plan, and "Geef iemand een zakje nieuws" below the letterboxes gives a present, with a
voucher on A4 to print. Payments go to a pretended payment company that takes no money: press "Betaal"
there. The app shows the plan and unpacks a present; choosing and paying is on the website.
[`docs/BILLING.md`](docs/BILLING.md) has the plans, the rules and how to try a failed payment or a renewal.

"Jouw gegevens", below the letterboxes, is the key of a person on its hook: who of the company looked
along with the family, a copy of everything in one ZIP (with a page to read it and a sheet to print),
and the end of the account. Website and app do the same; the file itself is fetched on the website.
[`docs/PRIVACY.md`](docs/PRIVACY.md) says what is kept and for how long.

Log in on the website as `beheer@demo.local` and open "De sleutelkast" to run the platform: what needs
attention, lists with a search, the log, and borrowing the key of a family for a while and for a reason.
[`docs/OPERATIONS.md`](docs/OPERATIONS.md#running-the-platform) has what to do with what you see there.

The key "Cijfers" there opens the bakery: visitors per week, how they found us, what families do, the
money, and how fast the pages open. "Maak het maandrapport" has one A4 per month to print. Visits are
counted only after a yes to the cookie; `/koekjes` explains it and changes the answer.

"Wachtwoord vergeten?" and a new account both send a mail with a link, which is in Mailpit. The app can
ask for these mails; the links open the website.

Someone who works for a care organization finds its building behind a letterbox of its own. Website
and app show the residents per site, who writes to them, and adding, changing and linking a resident.
Sites, colleagues and their access, the details of the organization, pausing a gazette and bringing
back a resident are on the website only. A family answers the invitation of an organization, and
changes or ends its consent, in both.

The link in an invitation opens the website. In the app, choose "Ik heb een uitnodiging" and paste
it; on a phone that reads Mailpit, use the address of your computer instead of `localhost`.

To run the API and worker in containers as well:
`docker compose --profile app up -d --build api worker`.

## Reset

`pnpm infra:down` stops the services and keeps the data. `docker compose down -v` also deletes all
local data; run `pnpm infra:up`, `pnpm db:migrate` and `pnpm db:seed` afterwards.

## Commands

| Command                      | What it does                                         |
| ---------------------------- | ---------------------------------------------------- |
| `pnpm lint`                  | ESLint and Prettier                                  |
| `pnpm typecheck`             | TypeScript in strict mode, every package             |
| `pnpm test`                  | Unit tests, no services needed                       |
| `pnpm test:e2e`              | API, worker, database and browser tests; needs infra |
| `pnpm build`                 | Production build of everything                       |
| `pnpm db:migrate`, `db:seed` | Apply migrations, load demo data                     |
| `pnpm browser:install`       | Download the Chromium that makes the PDFs            |

The browser tests and the PDFs use the same Chromium: `pnpm browser:install`, once.

## Layout

```
apps/api            NestJS on Fastify
apps/worker         BullMQ worker
apps/web            Next.js, statically rendered where possible
apps/mobile         Expo
packages/config        environment validation, shared tsconfig
packages/contracts     API schemas shared by server and clients
packages/database      Prisma schema, migrations, seed
packages/design        palette and street illustration for web, app and print
packages/domain        business rules without dependencies
packages/integrations  provider interfaces and mocks
packages/publication   layout engine, templates and print specifications
```
