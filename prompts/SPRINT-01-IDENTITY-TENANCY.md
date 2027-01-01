# Sprint 1 — Identity, authentication and tenant access

Implement users, secure authentication and tenant membership.

## Requirements
- Register, login, refresh, logout, current-user endpoints.
- Argon2id password hashing; short-lived access token; refresh token rotation/revocation.
- User profile locale and display name.
- Create consumer tenant and care-organization tenant.
- Tenant memberships with roles: owner, admin, editor, member, viewer, care_staff.
- Authorization guard resolves tenant context from authenticated membership; never trust client tenant ID alone.
- Add audit events for role changes and invitations.
- Add rate limiting for auth endpoints.
- Seed local demo users and tenants.

## Tests
- Valid and invalid login.
- Refresh rotation and reuse rejection.
- Disabled user rejected.
- Cross-tenant access denied.
- Role permission matrix.
- Password never returned or logged.

Commit: `feat: add identity and tenant access`.
