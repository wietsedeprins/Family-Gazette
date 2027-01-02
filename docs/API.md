# REST API Specification (v1)

Base URL: `/api/v1`. JSON requests and responses. Bearer access token except registration/login and explicitly public routes. All timestamps ISO-8601 UTC. UUID identifiers. Errors use `{ "error": { "code": "...", "message": "...", "correlationId": "..." } }`.

## Health
- `GET /health` (public) -> 200 `{status:"ok"|"degraded",dependencies:{database,redis}}`
- `GET /ready` (public) -> same body; 503 when a dependency is down

- `GET /metrics` -> Prometheus text, with `METRICS_TOKEN` as the bearer token; otherwise 404

Every response carries `x-correlation-id`.

## Authentication
- `POST /auth/register` `{email,password,displayName,locale?}` -> 201, same body as login; 409 when the address is taken
- `POST /auth/login` `{email,password}` -> `{accessToken,expiresIn,refreshToken,user}`; 401 for an unknown address, a wrong password and a disabled account alike
- `POST /auth/refresh` `{refreshToken}` -> same body as login, with a new refresh token
- `POST /auth/logout` -> 204, ends the current session
- `GET /me` -> `{id,email,emailConfirmed,displayName,locale}`
- `PATCH /me` `{displayName?,locale?}`

- `POST /auth/password-reset` `{email}` (public) -> 202, the same for an address without an account. The mail has a link to `/wachtwoord/nieuw#{token}` that works once, for an hour. At most five an hour per address.
- `POST /auth/password-reset/confirm` `{token,password}` (public) -> 204. Ends every session, confirms the address and mails that it happened. 400 for a link that was used or has expired.
- `POST /me/email-confirmation` -> 202, mails the link to `/bevestigen#{token}` again; it works for 7 days. Making an account sends the first one.
- `POST /auth/email-confirmation` `{token}` (public) -> 204

An address that is not confirmed yet stops nobody. It only gets no reminders.

Passwords have 12 to 128 characters. A refresh token works once. A second use within 10 seconds counts as a retry and gets a new token; a later one ends the session. Login, registration and refresh answer 429 past their rate limit.

## Your own data
See `PRIVACY.md` for what is in the copy and what deleting does.
- `GET /me/data` -> `{export,deletion,blockers:[{reason,name}],goesAlong:[name],deletionDays}`: the newest request of each kind, what stands in the way of deleting, and which accounts would go along
- `POST /me/data-requests` `{kind:"export"}` -> 201. While one is being made, asking again gives that one. Five a day.
- `POST /me/data-requests` `{kind:"deletion",password}` -> 201 with `scheduledFor`; 403 for a wrong password; 409 when others would be left without anybody in charge; 429 after five tries in 15 minutes
- `POST /me/data-requests/{requestId}/cancel` -> 200, keeps the account
- `GET /me/data-requests/{requestId}/file` -> `{url}` of the ZIP, for its owner, until `expiresAt`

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
- `PATCH /families/{familyId}` `{updatedAt,name?,timezone?,closingDay?,status?}` (family_admin), with status `active`, `paused` or `archived`
- `GET /families/{familyId}/members?cursor=&limit=` (every role)
- `PATCH /families/{familyId}/members/{memberId}` `{role}` (family_admin)
- `DELETE /families/{familyId}/members/{memberId}` -> 204 (family_admin, or the member who leaves)

There is no route that deletes a family; archiving takes its place. An archived family can be read and reopened, other changes answer 409. A family always keeps one family_admin.

## Notifications on the phone
- `GET /me/notifications` -> `{closing,birthdays,messages,chat,gazette}`, all booleans. Without a choice everything is on except `chat`.
- `PUT /me/notifications` with the same body, always all five -> the same
- `PUT /me/push-device` `{token}` -> 204. The Expo address of the phone that this session is on. An address that another session had moves to this one.
- `DELETE /me/push-device` -> 204. Signing out does it as well.

`closing` and `birthdays` are planned by the app itself and never sent by the server. The data of a notification is `{kind,familyId}`, and for `gazette` also `editionId`.

## Birthdays and the closing day
- `GET /families/{familyId}/birthdays?cursor=&limit=` (every role) -> from today on, each with `next` `{date,age}`. `age` is null without a year.
- `POST /families/{familyId}/birthdays` `{name,day,month,year?}` (family_admin, editor, contributor) -> 201; 409 past 200 of them
- `PATCH /birthdays/{birthdayId}` `{updatedAt,name,day,month,year}` (the same roles), always the whole date
- `DELETE /birthdays/{birthdayId}` -> 204 (the same roles)
- `GET /families/{familyId}/closing` (every role) -> `{closing:{closesOn,daysLeft,messages,wroteMyself,gazetteName,later},mailMe}`. `gazetteName` is the reader when there is only one, otherwise the family, and null without a reader. `later` holds the two closing days after this one. `closing` is null when the family has no closing day or takes a break.
- `PUT /families/{familyId}/closing/mail` `{mailMe}` (every role) -> the same body, for the caller only

Who celebrates 29 February does so on the 28th in other years. Composing an edition copies the birthdays of its period, and for a gazette also those of the 31 days after it.

`closingDay` of a family is a day of the month, 1 to 31. A shorter month ends earlier, so 31 is the last day, and that is where a family starts. Null turns it off. Closing stops nothing: it is the day on which the family wants to have everything. The worker mails on the last three days before it, between 9 and 20 hours for the family, to members who can write, have a confirmed address, did not write for this gazette yet and did not turn it off. Each gets one mail per closing day.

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

## Organizations
A care organization is the profile of a care account; `POST /tenants` with type `care_organization` creates one too. Owners and admins manage all of it. Everyone else only sees the sites they are assigned to, as `site_manager` (may change residents and links) or `site_staff` (may look). Anything at another site answers 404.
- `GET /organizations?cursor=&limit=` -> the caller's own organizations, each with the caller's role
- `POST /organizations` `{legalName,registrationNumber?,billingEmail?,defaultLocale?}`; the caller becomes owner
- `GET /organizations/{organizationId}`; the registration number and billing address are null for whoever does not manage it
- `PATCH /organizations/{organizationId}` `{updatedAt,legalName?,registrationNumber?,billingEmail?}` (owner, admin)
- `GET /organizations/{organizationId}/sites?cursor=&limit=&status=` -> the sites the caller may see
- `POST /organizations/{organizationId}/sites` `{name,address}` (owner, admin)
- `PATCH /organizations/{organizationId}/sites/{siteId}` `{updatedAt,name?,address?,status?}` (owner, admin); archiving answers 409 while residents live there

## Staff
All routes are for owners and admins.
- `GET /organizations/{organizationId}/staff?cursor=&limit=` -> members with their sites
- `PUT /organizations/{organizationId}/staff/{memberId}/sites` `{sites:[{siteId,role}]}` replaces the sites of a member
- `DELETE /organizations/{organizationId}/staff/{memberId}` -> 204, ends the membership and all site access at once
- `GET /organizations/{organizationId}/staff-invitations?cursor=&limit=`
- `POST /organizations/{organizationId}/staff-invitations` `{email,role,sites}` with role `care_staff` (at least one site) or `admin` (no sites) -> the invitation with `emailSent`
- `POST /organizations/{organizationId}/staff-invitations/{invitationId}/resend`
- `DELETE /organizations/{organizationId}/staff-invitations/{invitationId}` -> 204
- `POST /invitations/preview` `{token}` (public) -> `{organizationName,inviterName,email,role,siteNames}`; accepting goes through `POST /invitations/accept`

## Residents
A resident is a recipient of an organization instead of a family. There are no medical fields, and unknown fields are refused with 400.
- `GET /organizations/{organizationId}/residents?siteId=&status=&cursor=&limit=` -> by name; archived ones only with `status=archived`
- `POST /organizations/{organizationId}/residents` `{siteId,displayName,room?,locale?,deliveryMode?,consentGivenBy}` (site_manager), where `consentGivenBy` is `resident` or `representative`; the API records when and by whom
- `GET /residents/{residentId}` (site_staff)
- `PATCH /residents/{residentId}` `{updatedAt,...}` with any of the fields above or `status` (site_manager); moving needs site_manager at both sites, and bringing back an archived resident needs `consentGivenBy` again
- `DELETE /residents/{residentId}` -> 204 (site_manager): archives the resident and ends every link and invitation

## Links between residents and families
An organization cannot look up families. It invites an e-mail address, and a family_admin behind that address decides which family is linked. Scopes: `content`, and `content_and_chat`, which opens nothing yet (ADR-025).
- `GET /residents/{residentId}/family-links?status=&cursor=&limit=` (site_staff) -> links with the record of consent; ended ones with `status=revoked`
- `DELETE /residents/{residentId}/family-links/{linkId}` -> 204 (site_manager)
- `GET /residents/{residentId}/link-invitations?cursor=&limit=` (site_staff) -> open and declined invitations
- `POST /residents/{residentId}/link-invitations` `{email,relationshipLabel,accessScope?}` (site_manager) -> the invitation with `emailSent`
- `POST /residents/{residentId}/link-invitations/{invitationId}/resend` (site_manager)
- `DELETE /residents/{residentId}/link-invitations/{invitationId}` -> 204 (site_manager)
- `POST /link-invitations/preview` `{token}` (public)
- `POST /link-invitations/decline` `{token}` (public) -> 204
- `POST /link-invitations/accept` `{token,familyId,organizationMayPrint}` -> the linked resident; the caller must be signed in with the invited address and be family_admin of that family
- `GET /families/{familyId}/residents?cursor=&limit=` and `GET /families/{familyId}/residents/{residentId}` (family_admin, editor) -> only linked residents, without room or staff names
- `PATCH /families/{familyId}/residents/{residentId}` `{updatedAt,organizationMayPrint}` (family_admin)
- `DELETE /families/{familyId}/residents/{residentId}` -> 204 (family_admin), also when the family is archived

`organizationMayPrint` has no default: a link alone never lets the organization print or hand out what a family writes. Either side can end a link, which takes effect with the next request. A new link needs a new invitation and a new consent; the earlier record stays.

## Media and content
Only members of the family reach these; everyone else gets 404. A reader (`reader`) can only look.

- `GET /families/{familyId}/content-limits` -> photos per message for this plan, largest file, accepted types
- `POST /families/{familyId}/media` `{filename,mimeType,sizeBytes,checksum?}` -> `{mediaId,uploadUrl,headers,expiresAt}`. Send the file with one `PUT` to `uploadUrl`, with exactly those headers.
- `POST /media/{mediaId}/complete` checks the size, the checksum and the first bytes, and queues the photo. Repeating it changes nothing; on a `failed` photo it tries again.
- `GET /media/{mediaId}` -> `status` `pending`, `processing`, `ready`, `rejected` (with a `rejection`) or `failed`. Ask again until it is one of the last three. `thumbnailUrl` and `displayUrl` expire.
- `GET /media/{mediaId}/edit` -> `{original,edit}`: the photo as it was sent, and the changes that were made to it, or `null`. Only for who sent the photo, and not for a photo in the chat; others get 404.
- `POST /media/{mediaId}/edits` `{turn,crop:{x,y,width,height},brightness,contrast,saturation}` makes a new photo out of the original and answers with it, in `processing`. Put its id in the message with `PATCH /messages/{messageId}` once it is `ready`; until then nothing changes for the family. `turn` is 0, 90, 180 or 270 degrees to the right and comes first. `crop` is in parts of the turned photo, from 0 to 1, and keeps at least 200 by 200 pixels. The other three go from -50 to 50. When nothing is changed, the answer is the original itself.
- `GET /families/{familyId}/messages?status=&cursor=&limit=`: `submitted` (default), `archived`, or `draft` for your own drafts. Newest first.
- `POST /families/{familyId}/messages` `{body?,messageType?,sourceLocale?,mediaIds?}` makes a draft; it needs a text or a photo. Photos keep the order of `mediaIds`.
- `GET /messages/{messageId}`
- `PATCH /messages/{messageId}` `{updatedAt,body?,messageType?,sourceLocale?,mediaIds?}`, by the author only. 409 when it changed since `updatedAt`.
- `POST /messages/{messageId}/submit`: 409 while a photo is not ready
- `POST /messages/{messageId}/archive` and `/restore`, by the author, an editor or an admin
- `DELETE /messages/{messageId}`, by the author or an admin. A soft delete.

Once an edition with the message is approved, editing and deleting answer 409, until an admin reopens that edition. Archiving still works and changes nothing in that edition.

## Translation and AI
Nothing here ever changes a message, and nothing counts as approved before a person says so. See ADR-028 and ADR-029.

- `GET /families/{familyId}/assistance` -> `{tenantId,externalAiEnabled,canChange}`
- `PATCH /tenants/{tenantId}` `{externalAiEnabled}` (owner or admin of the account, audited). While it is off, nothing goes to a provider and asking for a translation answers 409.

Translations, readable by whoever reads the messages. Asking and reviewing is for the author of the message, an editor and an admin; `canTranslate` on a message says so.
- `GET /families/{familyId}/translations?locale=&cursor=&limit=` -> the feed, each message with its latest translation in that language, or null
- `GET /messages/{messageId}/translations` -> the latest version for each language
- `POST /messages/{messageId}/translations` `{targetLocales[],again?}` -> 202, the work is queued. At most 4 languages, none of them the language of the message. What is queued or still fits stays as it is, what failed is tried again, and what is outdated gets a new version. `again` makes a new version anyway. 409 for a draft.
- `PATCH /translations/{translationId}` `{updatedAt,body}` -> `reviewed`
- `POST /translations/{translationId}/approve` `{updatedAt}` -> `approved`. 409 when it changed since it was read, when the message changed after it was made, or when there is a newer version.
- `POST /translations/{translationId}/withdraw` `{updatedAt}` -> back to `reviewed`

`status` is about the work (`queued`, `ready`, `failed` with `failure` `unavailable`, `disabled`, `budget` or `gone`), `reviewStatus` about the words (`machine`, `reviewed`, `approved`). `outdated` means that the message changed since.

Layout suggestions, for an editor and an admin:
- `POST /families/{familyId}/layout-suggestions` `{recipientId,periodStart,periodEnd}` -> 202, both days included and at most a year. 409 when there are no messages.
- `GET /families/{familyId}/layout-suggestions?recipientId=` -> `{run}`, the latest for that recipient, or null. Each suggestion is a `template`, `grouping` or `headline`; runs from before ADR-058 may hold a `crop`, which nothing follows any more.
- `POST /layout-suggestions/{suggestionId}/accept` and `/reject` -> the run. 409 when the run is `outdated`, or when a headline no longer stands in the message or its approved translation.

Accepting records a choice. Composing an edition for the same recipient and the same days follows it, unless the run is `outdated` by then.

## Chat
Every family has one room. Whoever is an active member of the family reaches it, and nobody else; a reader (`reader`) reads along. Membership is checked on every request, so someone who is removed is out at once. Care staff have no access, see ADR-025.

- `GET /families/{familyId}/chat/rooms` -> the room with `unreadCount` (at most 100), `canWrite` and `blocked`
- `GET /chat/rooms/{roomId}/messages?cursor=&limit=` -> newest first, with the `revision` of the room
- `GET /chat/rooms/{roomId}/changes?after=&limit=` -> every message that is new, changed or deleted since that revision, as it is now. This is what a screen polls. Ask again with the new `revision`, at once while `hasMore` is true.
- `POST /chat/rooms/{roomId}/messages` `{body?,attachmentMediaId?,clientMessageId?}`, with at most 2000 characters. It needs a text or a photo. The photo is uploaded as for a message, and must be ready, your own and not in use. Sending the same `clientMessageId` again gives the first message back.
- `PUT /chat/rooms/{roomId}/read` `{sequence}` -> the room. Only moves forward.
- `PATCH /chat/messages/{messageId}` `{revision,body}`, by the author only. 409 when it changed since.
- `DELETE /chat/messages/{messageId}` -> 204, by the author or an admin. A soft delete: an empty message with `deleted` keeps its place.

At most 30 messages and 30 changes per person per minute; after that 429.

Moderation:
- `POST /chat/messages/{messageId}/reports` `{reason,note?}`, with `reason` `hurtful`, `too_personal` or `other` -> `{reachesAdmin}`, which is false when the only admin wrote the message. Reporting again changes nothing.
- `GET /families/{familyId}/chat/reports?status=open|resolved&cursor=&limit=` (family_admin) -> what the message said when it was reported, without who reported it, and without reports about the caller
- `POST /chat/reports/{reportId}/resolve` `{outcome}` (family_admin), `dismissed` or `handled`; settles every open report about that message
- `GET /families/{familyId}/chat/blocked-members?cursor=&limit=` (family_admin)
- `PUT` and `DELETE /families/{familyId}/chat/blocked-members/{memberId}` -> 204 (family_admin). Someone who is blocked reads along but writes nothing. An admin cannot be blocked.

## Editions and digital gazette
An edition is for one recipient, in one language, about a number of days. See ADR-032 for versions and ADR-033 for the files.

Everyone in the family reads an edition once it is finished (`editions:read`); before that it answers 404 to a contributor or a reader. An editor and an admin make and approve editions (`editions:manage`). A resident of a care organization can be the recipient while the link with the family is active. The organization itself does not see the edition.

- `POST /families/{familyId}/editions` `{recipientId,publicationType,periodStart,periodEnd,locale?,title?,grouping?}` -> 201, a `draft`. `publicationType` is `gazette`, `yearbook` or `special`. Both days included and at most a year. `grouping` (`month` or `topic`) makes the chapters of a yearbook. 409 when somebody is already making this one.
- `GET /families/{familyId}/editions?recipientId=&cursor=&limit=` -> the latest version of each, last period first, with the front page in `coverUrl`
- `GET /editions/{editionId}` -> also `issues`, `outdated` and `newMessageCount`
- `POST /editions/{editionId}/compose` `{title?,grouping?}` -> 202. Copies the messages and lets the worker make the pages: `composing`, then `review`. When there are pages already, it makes the next version: **the answer has another `id`**, and the old version is `cancelled`. 409 when there are no messages. At most 60 times an hour per person.
- `POST /editions/{editionId}/approve` `{updatedAt}` -> 202, `approved`, then `rendered` when the files are ready. 409 when the edition changed since it was read, when a message in it changed since (`outdated`), or when an issue is an `error`.
- `POST /editions/{editionId}/render` -> 202. Tries again to make the files of an approved edition that is `failed`.
- `POST /editions/{editionId}/cancel` -> 200, before approval only
- `POST /editions/{editionId}/reopen` (family_admin, audited) -> 201, a `draft` of the next version. The old version is withdrawn, unless it was already `shipped` or `delivered`. 409 while it is being printed.
- `GET /editions/{editionId}/preview` -> `{url,pages[{number,url,canArrange}]}`, the PDF and a picture of each page, for who makes the edition
- `GET /editions/{editionId}/pages/{page}/arrangements` -> how that page looks in every arrangement that fits (`wall`, `mixed`, `down`, `large`, `reading`), as shapes in millimetres, with what it has now and what the gazette would take itself. 404 for a page that has no choice, such as the front.
- `PUT /editions/{editionId}/pages/{page}/arrangement` `{arrangement,updatedAt}` (audited) -> 202. Makes the next version from the same messages and photos, with only that page changed. `arrangement: null` lets the gazette choose again. 409 when the edition changed since it was read, or when the page does not fit that way.
- `GET /editions/{editionId}/digital` -> the same for the finished edition, with its size and SHA-256, and the words in `articles` to read larger or have read aloud. 409 until it is ready.

Addresses of files are signed and work for 20 minutes at most. `canCompose`, `canCancel`, `canApprove`, `canRender`, `canReopen` and `canPrint` say what the caller can do now.

`status` is `draft`, `composing`, `review`, `approved`, `rendered`, `queued_for_print`, `printing`, `shipped`, `delivered`, `failed` or `cancelled`; from `queued_for_print` on it says how far the furthest printed copy is. `failure` is `unavailable` (trying again may help) or `invalid` (the pages did not pass the checks).

Issues have a `severity`. An `error` blocks approval: `photo_missing`, `text_outside_safe_area`, `text_overflow`. A `warning` is for a person to judge: `photo_low_resolution` (below 150 dpi on paper, with the `dpi`), `not_translated` and `unsupported_characters`.

## Print and delivery
An order is one parcel: one edition, for one recipient, in some copies. See ADR-036.

An editor and an admin order and cancel (`editions:manage`). Everyone in the family sees how far an order is; `address` is null for a contributor and a reader.

- `GET /editions/{editionId}/print-options` -> who can get a copy, with the address it would go to. `address` is null when there is none yet, and `openOrderId` names an order that is still on its way.
- `POST /editions/{editionId}/print-orders` `{recipientId?,copies?,notify?}` -> 201. Needs an `Idempotency-Key` header of 16 to 100 letters, digits, `-` or `_`: the same key with the same wishes gives the same order, and with other wishes 409. By default one copy for the recipient of the edition. 409 when the edition is not ready, when there is no address, or when a copy for this recipient is already on its way. At most 30 times an hour per person.
- `GET /families/{familyId}/print-orders?editionId=&recipientId=&cursor=&limit=` -> newest first
- `GET /print-orders/{printOrderId}`
- `PATCH /print-orders/{printOrderId}` `{notify}`, by who ordered only
- `POST /print-orders/{printOrderId}/cancel` -> 200, until someone starts: while it waits or has failed, and with our own printer also before printing starts. Asking again is fine.

`status` goes forward only: `queued`, `submitted`, `printing`, `printed`, `shipped`, `delivered`. An order can also be `failed`, until somebody of the company looks at it, or `cancelled`. `address` is the address at the moment of ordering and never changes. Who ordered gets an e-mail when it is `shipped` and when it is `delivered`, unless `notify` is false.

`POST /webhooks/print/{providerCode}` is for a printing house outside, now only `external`. The body is `{id,reference,status,tracking?}`. The header `x-print-signature` is `t=<seconds>,v1=<HMAC-SHA256 of "<seconds>.<body>">`, made with `PRINT_WEBHOOK_SECRET`. A message that is not signed, or more than five minutes old, gets 401. Each `id` counts once, and everything that is understood gets 204, also when it changes nothing.

## Subscriptions, payments and gifts
What the plans hold and how money moves is in [`BILLING.md`](BILLING.md). Amounts are whole cents, VAT included.

Everybody in the family reads the plan. Choosing, paying, cancelling and seeing payments is for the owner and admins of the account (`canManage`), also when they are not in the family; a family member gets 403 there, and anyone else 404.

- `GET /plans` (public) -> the plans from small to large, what each allows, and what it costs as a present
- `GET /families/{familyId}/subscription` -> `{subscription,entitlements,usage,canManage,canRedeem}`. `subscription` is null on the free plan. `renewal` is what is charged at the end of the period, or null when it ends then. `graceEndsAt` is there while it is `past_due`.
- `GET /families/{familyId}/subscription/quote?planCode=&interval=` -> what choosing would do: `effect` `none`, `keep`, `pay_now` with `amountMinor`, `later` with `startsAt`, or `refused`
- `POST /families/{familyId}/subscription` `{planCode,interval}` with an `Idempotency-Key` -> `{effect,paymentId,checkoutUrl}`. With `pay_now`, send the person to `checkoutUrl`; the plan starts when it is paid. Choosing what the family has already takes back a cancellation (`keep`). 409 when the key was used for something else or its payment has ended. 503 when the payment company does not answer; try again with the same key.
- `POST /families/{familyId}/subscription/cancel` -> the overview. It runs until the last day that was paid.
- `GET /families/{familyId}/payments?cursor=&limit=` -> newest first
- `GET /payments/{paymentId}` for who paid, and for who manages the account. Asks the payment company while it is open, so use it on the page that people come back to, `/betaling/{paymentId}`.
- `GET /payments/{paymentId}/receipt` -> 409 until it is paid

Presents. Anyone with an account can buy one.
- `POST /gifts` `{planCode,months,senderName,recipientName,message?,delivery,recipientEmail?}` with an `Idempotency-Key` -> 201 `{giftId,paymentId,checkoutUrl}`. `delivery` is `print` or `email`; with `email` the worker mails the code after the payment.
- `GET /gifts?cursor=&limit=` and `GET /gifts/{giftId}` -> only what the caller bought. `code` is there while it can be used.
- `POST /gifts/preview` `{code}` (public) -> who gives what. 404 for a code that does not exist, 409 when it was used, 410 when it has expired.
- `POST /gifts/redeem` `{code,familyId}` -> the overview of that family, for its family_admin or who manages the account (`canRedeem`). 409 also when the family has another plan.

- `GET /me/purchases?cursor=&limit=` -> what the caller paid, newest first, with `lastDay` and `canWithdraw`.
- `POST /withdrawals` `{name,email,purchase}` (at most ten an hour per person) -> `{receivedAt,purchase,email,refund}`. Always 200 when the form is complete, because sending it is what counts. `refund` has the amount and the last day when `purchase` holds the number of a receipt that the caller paid in the last 14 days, and is null when a person has to look it up. Sending the same again gives the first answer.

`POST /webhooks/payments/{providerCode}` is for the payment company. Only the `id` in it is used, to ask the company how that payment is, so it needs no signature and repeating it changes nothing. 200 also for an id that we do not know; 503 asks to send it again.

`GET` and `POST /mock-payments/{mockPaymentId}` are the page of the pretended payment company. They are 404 in production.

**402** means that the plan of the family does not have this: one more recipient, photo, message, gazette or copy, or another kind of publication. A larger plan takes it away.

## Admin
For an owner or admin of the tenant of type `platform`. To everybody else, the printing house included, these routes are 404. No answer holds a message, a photo, a title or a word of the chat.
- `GET /admin/overview` -> `{counts,attention,queues}`. `queues` is null when Redis does not answer.
- `GET /admin/users`, `/admin/tenants`, `/admin/families`, `/admin/editions`, `/admin/subscriptions`, each with `?q=&status=&cursor=&limit=` -> newest first. `q` is an id or part of a name; for people also a whole e-mail address. Addresses are shown as `l•••@voorbeeld.be`. `status=leaving` gives the people who asked to delete their account.
- `GET /admin/statistics?weeks=4|12|52` or `?month=YYYY-MM` -> visitors per week and where they came from, how far new accounts came, use, money, and load time and errors per kind of page, next to the same time before. Days and weeks follow Belgium.
- `GET /admin/audit-logs?action=&tenantId=&actorId=&cursor=&limit=` -> `action` is `support.started`, or `support` for all of them

Support access: looking along with one family, for a while and for a reason. The family gets a mail.
- `POST /admin/support-access` `{familyId,reason,minutes:30|60|240}` -> 201; 409 when this operator has one for this family
- `GET /admin/support-access?cursor=&limit=` -> of everybody
- `GET /admin/support-access/{supportId}/family` -> members, recipients with addresses, gazettes, orders, subscription and payments. Only for who asked; 403 when it is over. Every call is in the audit log.
- `POST /admin/support-access/{supportId}/end` -> 200, by any operator
- `GET /families/{familyId}/support-access` -> for the family itself: who looked along, when and why


The production board is for an owner, admin or editor of the tenant of type `platform`, which only the database can make. To everybody else these routes are 404. Every change, and every opened package, is in the audit log of the family's account.
- `GET /admin/print-orders?group=&provider=&cursor=&limit=` -> newest first, with `counts` per group: `to_print`, `printing`, `printed`, `shipped`, `delivered`, `failed`. An order shows its number, city and pages, and no names, titles or streets.
- `GET /admin/print-orders/{orderId}`
- `GET /admin/print-orders/{orderId}/package` -> `{url}` of a ZIP with the pages and a sheet with the address, for our own printer
- `POST /admin/print-orders/{orderId}/progress` `{status,carrier?,trackingCode?,trackingUrl?}`, for our own printer. Saying the same twice is fine, going back is 409.
- `POST /admin/print-orders/{orderId}/retry` -> 200. Takes a `failed` order up again. Asking twice gives one parcel.
- `POST /admin/print-orders/{orderId}/assign` `{provider}` -> 200. Another printer takes over, until someone starts.

## Contact

- `GET /company` -> `{name,address,email,phone,vatNumber}`, from the configuration. `null` is not filled in yet. Public.
- `POST /contact` `{topic,name,email,message}` -> 204, or 503 when the mail was not accepted. `topic` is `gazette`, `order`, `own-data`, `care-home` or `other`. Public, at most ten an hour per address. Nothing is stored: the mail to `CONTACT_EMAIL` is the only copy.

## Statistics of visitors
All three are public, and for the website only. Call the first one only after somebody said yes to the cookie.
- `POST /statistics/events` `{visitorId,events:[{kind,page,source?,loadMs?}]}` -> 204. `visitorId` is a random UUID from the cookie. `kind` is `page`, `account` or `error`. `page` is a name out of a fixed list, and anything else, such as an address or the text of an error, is refused.
- `POST /statistics/consent` `{answer:"yes"|"no"}` -> 204. Adds one to a number per day, without who said it.
- `POST /statistics/forget` `{visitorId}` -> 204. Deletes everything of this visitor.

## API conventions
- Pagination: opaque cursor + limit (default 25, max 100).
- Idempotency-Key required for choosing a plan, buying a present and ordering a print. Messages of a provider are idempotent by themselves.
- Use optimistic concurrency (`updatedAt` or version) for edits.
- Uploads use signed URLs; API never proxies large binary files.
- Return 404 rather than disclose resources outside caller's authorization scope.
