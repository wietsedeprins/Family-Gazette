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
- `GET /families`
- `POST /families` `{tenantId,name,timezone}`
- `GET /families/{familyId}`
- `PATCH /families/{familyId}` `{name?,timezone?,status?}`
- `POST /families/{familyId}/invitations` `{email,role}`
- `GET /families/{familyId}/members`
- `PATCH /families/{familyId}/members/{memberId}` `{role,status}`
- `DELETE /families/{familyId}/members/{memberId}`

## Recipients
- `GET /families/{familyId}/recipients`
- `POST /families/{familyId}/recipients` `{displayName,postalName?,address,locale,deliveryMode}`
- `GET /recipients/{recipientId}`
- `PATCH /recipients/{recipientId}`
- `DELETE /recipients/{recipientId}` (soft archive; preserve historic editions)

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
