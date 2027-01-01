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
- [ ] Tenant and family authorization tests. (Tenants done in Sprint 1; families follow in Sprint 2.)
- [ ] PostgreSQL RLS policies enabled and tested.
- [ ] Signed object URLs expire quickly; buckets remain private.
- [ ] Upload validation and malware scanning.
- [ ] Webhook signatures, timestamp tolerance and replay protection.
- [ ] Rate limiting and bot protection. (Rate limits on sign-in, registration and invitations done; bot protection open.)
- [ ] E-mail address verification. Until then, registration reveals whether an address has an account.
- [ ] Audit logs for admin access, exports, deletion and role changes.
- [ ] Data export, correction and deletion workflows.
- [ ] Backup encryption and restore test.
- [ ] Incident response and breach notification playbook.
- [ ] Retention schedules for content, chat, billing, documents and logs.
- [ ] Accessibility review (WCAG 2.2 AA target).
- [ ] Penetration test before broad public launch.

## Care organization boundary
Care staff only see residents assigned to their organization/site. A family link is explicit and revocable. Do not expose clinical records or medical details; the product is a family communication/publishing tool, not an electronic health record.
