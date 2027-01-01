# Sprint 2 — Family management, invitations and multiple recipients

## Requirements
- Family CRUD, family memberships, invitations with hashed single-use expiring tokens.
- Roles: family_admin, editor, contributor, reader.
- User can belong to multiple families.
- Multiple recipients per family, each with locale, delivery mode and postal address.
- Recipient archive must preserve historical editions.
- Invitation accept flow; revoke and resend invitation.
- Web UI for family settings, member list and recipient management.
- Audit family membership and recipient changes.

## Tests
- Invite acceptance, expiry, replay and revocation.
- A user cannot read another family's members or recipients.
- Multiple recipients can be attached to one family.
- Archiving recipient does not delete editions.
- UI validation and mobile responsive behavior.

Commit: `feat: add family and recipient management`.
