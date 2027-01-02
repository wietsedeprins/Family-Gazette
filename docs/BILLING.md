# Plans, payments and presents

What a family can do follows from its plan. This page says what happens with the money, and what has to be decided before anybody really pays. The choices behind it are ADR-039 to ADR-042 and ADR-057.

## Plans
`packages/config/src/plans.ts` holds the plans, their prices and their limits. `PLANS_FILE` names a JSON file that takes its place, in the same shape, without a new build. The API and the worker need the same file, and stop at start-up when it is wrong.

**The prices are examples.** Nobody in the business chose them yet.

| | Free | Digitaal | Op papier | Hele familie |
| --- | --- | --- | --- | --- |
| Month / year | | € 4,95 / € 49,50 | € 12,95 / € 129,50 | € 24,95 / € 249,50 |
| Recipients | 1 | 3 | 4 | 14 |
| Photos in a message | 3 | 5 | 10 | 20 |
| Messages a month | 20 | 100 | no limit | no limit |
| Gazettes a month, for each recipient | 1 | 1 | 1 | 2 |
| Publications | gazette | gazette | gazette, special | gazette, special, yearbook |
| Copies on paper a month | 0 | 0 | 1 | 8 |
| Can be a present | | no | yes | yes |

- Amounts are whole cents with a currency, and include VAT.
- A month is a calendar month in Belgium.
- Residents that a care organization shares do not count as recipients. A correction of a gazette does not count again, and neither does a print order that was cancelled. A deleted message does count.
- A limit answers 402. Nothing that exists is ever taken away: a family with fourteen recipients that goes to a smaller plan keeps them, and cannot add one.
- A plan code is stored with subscriptions. To stop selling a plan, keep it in the list until nobody has it; a plan that is gone gives the free limits and ends at the next renewal.
- A new price counts from the next renewal, also for existing subscriptions. Tell people first.

## The life of a subscription

| Status | Means | The family has |
| --- | --- | --- |
| `active` | paid until `current_period_end` | its plan |
| `past_due` | a renewal failed | its plan, for 14 days |
| `cancelled` | ended after somebody stopped it | the free limits |
| `expired` | a present ran out, or nobody paid | the free limits |

`trialing` and `paused` exist in the database and nothing uses them yet.

1. **Start.** Choosing a plan gives a page of the payment company. The subscription exists from the moment that the company says it is paid. Who leaves the page has nothing and owes nothing.
2. **Renewal.** At the end of a period the worker charges the same person again, without asking. The new period follows the old one on the same day of the month; what starts on the 31st ends on the last day of a shorter month.
3. **Failure.** The subscription becomes `past_due` and who pays gets a mail. We try again after 3 and after 7 days. After 14 days it ends. Who pays in between goes on from the old end date, so the days in between are not free. A bank that takes days to answer is not a failure.
4. **Stopping.** It runs until the last day that was paid, and can be taken back until then by choosing the same plan again. A `past_due` subscription stops at once. An archived family is not charged again.
5. **Money back.** After a withdrawal the software gives the money back, see below. Any other money back happens at the payment company. We hear about it, mark the payment as `refunded`, and do not charge again. The family keeps the period; end it by hand if that is not the intention. A payment that was only partly given back stays `paid`.

One family has at most one subscription that runs; an index guarantees it. Who pays is the owner or an admin of the account. The family sees the plan and its limits, and no payments.

## Changing plans
More is for now, less is for later.

- **A larger plan, or from a month to a year:** a new period starts when it is paid. The price is the full price of the new plan without the unused part of the old one: `floor(paid × time left / length of the period)`, to the millisecond. So € 12,95 with half a month left makes € 24,95 cost € 18,48.
- **A smaller plan, or from a year to a month:** starts at the end of the period. Nothing is paid now and nothing is given back.
- When what is left is worth more than the new price, the change waits for the end of the period too.
- A family on a present can go to something larger, with the value of the present taken off. It cannot go to something smaller before the present ends.

`GET /families/{familyId}/subscription/quote` says all this before anybody decides.

## Presents
Somebody pays 3, 6 or 12 months of a plan once. Twelve months cost the price of a year. They print a voucher, or we mail the code.

- The code has 16 signs and follows from `GIFT_CODE_SECRET` and the id of the present. The database has only its SHA-256. The buyer can look it up until it is used. **A new secret makes every code that is still out useless.**
- It works once, until a year after it was paid. Two people who use it at the same moment: one gets it.
- An admin of the family can unpack it, and so can who manages the account.
- A family without a plan gets this one, and it ends by itself. A family with the same plan gets the months added. A family with another plan has to wait until that ends.
- On the website `/cadeau/geven` gives one, `/cadeau` opens one, and `/cadeaus` shows what somebody gave, with the voucher.
- Money back makes a code that was not used invalid. A present that was unpacked stays, except after a withdrawal.

## Withdrawing
A consumer can withdraw within 14 days without a reason. `/herroepen` on the website does that after signing in; a link with the words of the law leads there from the footer, the rules, the subscription and a present. The app has "Je aankopen", with a button for each purchase. Who cannot sign in is pointed to the form on paper and the contact page, which are open to everybody.

1. **What somebody sends is always kept and confirmed**, also when it is late or when we cannot find the purchase. The mail with the day, the hour and the words is the proof. The worker sends it in its next round, within a minute, and tries until the mail server takes it.
2. **We find the payment** by the number of the receipt, among what the person who is signed in paid. The address in the form is only where the proof goes. The day of payment does not count, and the last day is the fourteenth after it, until midnight in Belgium. A start, a change and a present have these days. A renewal goes on with the same agreement and has none.
3. **The payment is undone at once.** A new subscription ends, and the family goes on with the free limits. After a change the plan of before is back, with its own end date. A present that was not unpacked loses its code, and one that was is taken from the family. Messages, photos and gazettes stay.
4. **The whole amount goes back**, also when a gazette was printed meanwhile. That is our own choice and more than the law may ask. The worker asks the payment company and keeps asking until the payment is `refunded`. Nobody is ever charged because of a withdrawal: a plan of before whose end has passed meanwhile simply ends.
5. **A person does the rest.** A mail goes to `CONTACT_EMAIL` when we did not find the payment, when the 14 days are over, when something else was bought on top of it since, or when the payment company refuses. It has to be settled within 14 days after the withdrawal.

The form on paper is `/herroepen/formulier`, one A4. To try a refund with the mock, pay, withdraw, and wait a minute.

## Payments
- No card or bank number ever reaches us: the page is the company's. We keep its ids for the payment and the customer.
- A webhook proves nothing, so we believe only its id and ask the company ourselves. The same message twice changes nothing. An amount that is not what we asked is logged and changes nothing.
- The worker asks about every open payment too, so all of this works on a computer that nobody can reach.
- Every payment has a key. Pressing twice, or a second worker, gives the same payment.
- Receipts are numbered without gaps, one series a year. They keep the plan, the rate and the country of that day. A payment stays when the family is gone.

### Trying it
`PAYMENT_PROVIDER=mock` is the default. Its page is `/proefbetaling/{id}` on the website, and also lets a payment fail, or only the ones after it. That page is at `APP_URL`; with `localhost` there, a phone cannot open it, so pay on the computer or put the address of the computer in `APP_URL`. By hand:

```sh
curl -X POST localhost:3001/api/v1/families/$FAMILY/subscription -H "authorization: Bearer $TOKEN" -H "idempotency-key: $(uuidgen)" \
  -H 'content-type: application/json' -d '{"planCode":"op-papier","interval":"month"}'
curl -X POST localhost:3001/api/v1/mock-payments/mock_$PAYMENT -H 'content-type: application/json' -d '{"outcome":"paid"}'
```

`outcome` is `paid`, `paid_once` (the renewals after it fail), `failed` or `cancelled`. To see a renewal, move the end of the period to now and wait a minute:
`UPDATE subscriptions SET current_period_end = now() WHERE family_id = '…';`

### Mollie
`PAYMENT_PROVIDER=mollie` with `MOLLIE_API_KEY`; a `test_` key takes no money. `API_URL` has to be reachable for its messages. Without that the worker finds out within a minute.

The adapter follows the types of Mollie's own library, version 4.7.0. **It has not been used with a real account.** Before production: a payment, a renewal by card and by direct debit, a refusal, a refund and a chargeback with a test key.

## Before anybody really pays
These are questions for an accountant and a lawyer. The product makes no claim about the answers.

- [ ] Real prices and limits.
- [ ] **VAT.** One rate for everything is a placeholder: 21 %, Belgium.
  - Which rate goes for the digital gazette, and which for one on paper? What about a plan with both?
  - Buyers in other countries of the EU: from which amount does their rate count, and do we register for OSS? `vat` has one country now.
  - Is a present a voucher for one purpose, with VAT at the sale, or for several?
- [ ] **Invoices.** A receipt has our details and the VAT. A company that buys needs its own VAT number on an invoice, and Belgium asks for structured e-invoices between companies. Neither is here.
- [ ] A credit note for money that was given back. Now the receipt only shows the date.
- [ ] **The button to withdraw.** It is there. Have a lawyer confirm the words, the steps and the mail. **Ask first whether it may be behind signing in**: Wietse chose that, and the Dutch consumer association is reported to say that it may not. We know the Belgian law of 19 July 2026 only from what law firms write about it. Ask also about a last day in a weekend or on a holiday: we count 14 days, and what comes later goes to a person.
- [ ] A withdrawal and a refund with a test key of Mollie.
- [ ] **Consumer law.** A reminder before a yearly renewal; stopping as easily as starting; the smallest time that a gift voucher has to be valid.
- [ ] How long payments and receipts are kept, and what goes when an account is deleted.
- [ ] Terms, privacy notice and processor agreement with the payment company.
- [ ] **The app stores.** Apple and Google have rules of their own about selling digital subscriptions in an app. The app shows a plan and unpacks a present, and paying is on the website. Check the rules of that day for the Belgian stores before the app is submitted, also about the link.
- [ ] Billing of care organizations. Each family pays for itself; an organization that pays for its residents does not exist yet.
