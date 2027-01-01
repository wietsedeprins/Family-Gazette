# Sprint 8 — Digital editions and hybrid print fulfillment

## Requirements
- Authenticated digital edition reader with private signed document access.
- PrintProvider interface with MockPrintProvider, InHousePrintProvider and ExternalPrintProvider adapter.
- In-house operator queue: downloadable print package, status updates and manual completion.
- External provider adapter uses environment configuration; no real provider credentials required.
- Idempotent print order submission and webhook handling.
- Snapshot recipient shipping address at order creation.
- Shipment tracking state and customer notifications.
- Admin production board with filters and retry actions.
- Failed jobs go to dead-letter state and can be safely retried.

## Tests
- Unauthorized digital document access denied.
- Duplicate request does not create duplicate print orders.
- Webhook signature and replay protection.
- In-house and external mock flows.
- Address snapshot unaffected by later recipient edits.

Commit: `feat: add digital and hybrid print fulfillment`.
