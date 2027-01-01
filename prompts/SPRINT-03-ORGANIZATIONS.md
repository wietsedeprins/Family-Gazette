# Sprint 3 — Care organizations, sites and resident-family links

## Requirements
- Organization profile and multiple sites.
- Resident records represented as publication recipients; do not add clinical/medical fields.
- Staff membership and site-scoped permissions.
- Link multiple families to a resident with explicit access scope.
- Organization portal screens: sites, residents, linked families, staff.
- Staff must only see residents in assigned sites.
- Record consent/authorization metadata and link lifecycle; do not assume organization automatically has permission to publish family content.

## Tests
- Staff from site A cannot access residents in site B.
- Family can only access explicitly linked recipient.
- Revoked family link immediately denies access.
- Audit resident and link changes.
- No medical-record functionality.

Commit: `feat: add care organization portal`.
