# REST API Specification (v1)

Base URL: `/api/v1`. JSON requests and responses. Bearer access token except registration/login and explicitly public gift redemption. All timestamps ISO-8601 UTC. UUID identifiers. Errors use `{ "error": { "code": "...", "message": "...", "correlationId": "..." } }`.

## Health
- `GET /health` (public) -> 200 `{status:"ok"|"degraded",dependencies:{database,redis}}`
- `GET /ready` (public) -> same body; 503 when a dependency is down

Every response carries `x-correlation-id`.

## Authentication
- `POST /auth/register` `{email,password,displayName,locale?}` -> 201, same body as login; 409 when the address is taken
- `POST /auth/login` `{email,password}` -> `{accessToken,expiresIn,refreshToken,user}`; 401 for an unknown address, a wrong password and a disabled account alike
- `POST /auth/refresh` `{refreshToken}` -> same body as login, with a new refresh token
- `POST /auth/logout` -> 204, ends the current session
- `GET /me` -> `{id,email,displayName,locale}`
- `PATCH /me` `{displayName?,locale?}`

Passwords have 12 to 128 characters. A refresh token works once. A second use within 10 seconds counts as a retry and gets a new token; a later one ends the session. Login, registration and refresh answer 429 past their rate limit.

## Tenants
A tenant is an account: a family or a care organization. Roles: owner, admin, editor, member, viewer, care_staff.
- `GET /tenants?cursor=&limit=` -> the caller's own accounts, each with the caller's role
- `POST /tenants` `{name,type,defaultLocale?}`, with type `consumer` or `care_organization`; the caller becomes owner
- `GET /tenants/{tenantId}` (every role)
- `GET /tenants/{tenantId}/members?cursor=&limit=` (owner, admin, editor, member)
- `PATCH /tenants/{tenantId}/members/{memberId}` `{role}` (owner, admin)
- `POST /tenants/{tenantId}/invitations` `{email,role}` (owner, admin) -> `{id,token,expiresAt}`; the token is shown once and is valid for 7 days
- `POST /invitations/accept` `{token}` -> the account; the caller must be signed in with the invited address

Only an owner can appoint, change or invite an owner or admin. An account always keeps one owner. `care_staff` exists only in a care organization.

## Families
A family lives in a family account and has members of its own, with the roles family_admin, editor, contributor and reader. Being a member of the account gives no access to a family, and the other way round. `POST /tenants` with type `consumer` also creates the first family, with the same name.
- `GET /families?cursor=&limit=&status=` -> the caller's own families, each with the caller's role; archived ones only with `status=archived`
- `POST /families` `{tenantId,name,timezone?}` (owner or admin of a family account); the caller becomes family_admin
- `GET /families/{familyId}` (every role)
- `PATCH /families/{familyId}` `{updatedAt,name?,timezone?,status?}` (family_admin), with status `active`, `paused` or `archived`
- `GET /families/{familyId}/members?cursor=&limit=` (every role)
- `PATCH /families/{familyId}/members/{memberId}` `{role}` (family_admin)
- `DELETE /families/{familyId}/members/{memberId}` -> 204 (family_admin, or the member who leaves)

There is no route that deletes a family; archiving takes its place. An archived family can be read and reopened, other changes answer 409. A family always keeps one family_admin.

## Family invitations
- `GET /families/{familyId}/invitations?cursor=&limit=` (family_admin) -> open invitations, expired ones included
- `POST /families/{familyId}/invitations` `{email,role}` (family_admin) -> `{id,email,role,expiresAt,emailSent}`; 409 when the person is already a member or already invited
- `POST /families/{familyId}/invitations/{invitationId}/resend` (family_admin) -> same body, with a new link and 7 new days; the earlier link stops working; at most 5 times a day
- `DELETE /families/{familyId}/invitations/{invitationId}` -> 204, revokes it (family_admin)
- `POST /family-invitations/preview` `{token}` (public) -> `{familyName,inviterName,email,role}`
- `POST /family-invitations/accept` `{token}` -> the family; the caller must be signed in with the invited address

The link works once and for 7 days. Its token is only in the e-mail, never in an API response, so accepting also verifies the address of the account. `emailSent: false` means that the mail server refused; the invitation stands and can be sent again. Unknown, expired, used, revoked and misaddressed tokens all answer 404, and so does one whose sender is no longer family_admin.

## Recipients
- `GET /families/{familyId}/recipients?cursor=&limit=&status=` (family_admin, editor); archived ones only with `status=archived`
- `POST /families/{familyId}/recipients` `{displayName,postalName?,address?,email?,locale?,deliveryMode?}` (family_admin)
- `GET /recipients/{recipientId}` (family_admin, editor)
- `PATCH /recipients/{recipientId}` `{updatedAt,...}` with any of the fields above or `status` (family_admin)
- `DELETE /recipients/{recipientId}` -> 204 (family_admin): archives the recipient and keeps every edition; `PATCH` with `status: "active"` brings the recipient back

An address is `{line1,line2?,postalCode,city,region?,countryCode?}` and is required unless `deliveryMode` is `digital`. `updatedAt` in a `PATCH` is the value that was read before; 409 means that someone else changed it since.

## Organizations and care residents
- `POST /organizations` `{legalName,registrationNumber?,billingEmail?}`
- `POST /organizations/{organizationId}/sites` `{name,address}`
- `POST /organizations/{organizationId}/residents` `{displayName,siteId,locale,deliveryMode}`
- `POST /recipients/{recipientId}/family-links` `{familyId,relationshipLabel,accessScope}`
- `GET /organizations/{organizationId}/residents`
- `GET /organizations/{organizationId}/sites`

## Media and content
- `POST /media/upload-intents` `{filename,mimeType,sizeBytes,checksum?}` -> signed upload URL + mediaAssetId
- `POST /media/{mediaId}/complete`
- `GET /families/{familyId}/messages?cursor=&limit=`
- `POST /families/{familyId}/messages` `{body,messageType,sourceLocale,mediaIds[]}`
- `GET /messages/{messageId}`
- `PATCH /messages/{messageId}` `{body?,mediaIds?}`
- `POST /messages/{messageId}/submit`
- `DELETE /messages/{messageId}` (soft delete; reject if included in immutable edition unless explicit correction workflow)

## Translation and AI
- `POST /messages/{messageId}/translations` `{targetLocales[]}`
- `GET /messages/{messageId}/translations`
- `POST /publications/layout-suggestions` `{familyId,recipientId,periodStart,periodEnd,templateId?}`
- `POST /editions/{editionId}/ai-suggestions/{suggestionId}/accept`
AI suggestions never overwrite source content automatically.

## Chat
- `GET /families/{familyId}/chat/rooms`
- `GET /chat/rooms/{roomId}/messages?cursor=&limit=`
- `POST /chat/rooms/{roomId}/messages` `{body,attachmentMediaId?}`
- `PATCH /chat/messages/{messageId}` `{body}`
- `DELETE /chat/messages/{messageId}` (soft delete)
Use WebSocket/SSE for realtime delivery as a later optimization; REST polling is acceptable in MVP. Chat room membership and family membership must be checked on every request.

## Editions and digital gazette
- `POST /families/{familyId}/editions` `{recipientId,publicationType,periodStart,periodEnd,locale,templateId?}`
- `GET /families/{familyId}/editions`
- `GET /editions/{editionId}`
- `POST /editions/{editionId}/compose`
- `POST /editions/{editionId}/render`
- `POST /editions/{editionId}/approve`
- `GET /editions/{editionId}/preview` -> signed URL
- `GET /editions/{editionId}/digital` -> authenticated document access
- `POST /editions/{editionId}/reopen` (admin-only, audited; create new version/snapshot)

## Print and delivery
- `POST /editions/{editionId}/print-orders` `{productionMode:"in_house"|"external",providerCode?}`
- `GET /print-orders/{orderId}`
- `POST /print-orders/{orderId}/retry` (admin-only, idempotent)
- `POST /webhooks/print/{providerCode}` (signature verification required)
- `GET /recipients/{recipientId}/shipments`

## Subscriptions, payments and gifts
- `GET /subscription-plans`
- `POST /families/{familyId}/subscriptions` `{planCode,billingInterval}`
- `GET /families/{familyId}/subscription`
- `POST /subscriptions/{subscriptionId}/cancel`
- `POST /payments/checkout` `{subscriptionId,returnUrl}`
- `POST /webhooks/payments/{providerCode}` (signature verification and replay protection)
- `POST /gift-subscriptions` `{planCode,durationMonths,recipientEmail,giftMessage?}`
- `POST /gift-subscriptions/redeem` `{token,accountDetails}`

## Admin
- `GET /admin/overview`
- `GET /admin/editions?status=`
- `GET /admin/print-orders?status=`
- `POST /admin/print-orders/{orderId}/assign`
- `GET /admin/audit-logs`
All admin routes require explicit platform role and are audited.

## API conventions
- Pagination: opaque cursor + limit (default 25, max 100).
- Idempotency-Key required for payment checkout, print order creation and provider webhook processing.
- Use optimistic concurrency (`updatedAt` or version) for edits.
- Uploads use signed URLs; API never proxies large binary files.
- Return 404 rather than disclose resources outside caller's authorization scope.
