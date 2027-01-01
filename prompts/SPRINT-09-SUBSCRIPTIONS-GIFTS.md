# Sprint 9 — Subscription, payment and gift subscriptions

## Requirements
- Configurable plans and entitlements: cadence, recipient count, image/message limits, publication type.
- Subscription lifecycle and proration policy documented.
- PaymentProvider interface with MockPaymentProvider and Mollie adapter.
- Hosted checkout; never store card data.
- Verify payment webhooks and process idempotently.
- Gift subscription purchase, hashed redemption token, expiry and redemption.
- Payment history, invoices/receipts and cancellation flow.
- Currency stored explicitly; amounts as integer minor units.
- VAT/tax handling must be configurable and reviewed for Belgium/EU before production.

## Tests
- Mock checkout end-to-end.
- Duplicate webhook idempotency.
- Failed payment transitions to past_due.
- Gift token single-use and expiry.
- Entitlement enforcement for recipients and media count.
- No card data stored.

Commit: `feat: add subscriptions and gift plans`.
