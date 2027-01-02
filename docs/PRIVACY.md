# Privacy

What we keep, for how long, and what people can do about it. This describes what the software does. It is not the privacy notice for customers: that one needs the name and address of the company, the list of processors and a lawyer.

## What we keep, and why
| What | Why | Who can see it |
| --- | --- | --- |
| Name, e-mail address, language, password hash | To have an account | The person; the family sees the name. Our own people see the name and a hidden address |
| Messages, photos, captions, translations | To make the gazette | The family |
| Chat | To talk to each other | The active members of the family |
| Names and addresses of recipients | To write on the envelope | The family; the printing house, per order |
| Residents of a care home: name, site, room, consent | To let them get a gazette | Staff of that site |
| Gazettes: texts, names and pages as they were approved | It is what was printed | The family |
| Payments and receipts | Accounting law | Who manages the account; our own people during support |
| A withdrawal from a purchase: name, e-mail address, what somebody wrote | Proof for both sides that it was sent, and when | Our own people, in the mailbox of `CONTACT_EMAIL` when a person has to look at it |
| Audit log: who did what, with ids | To find out what happened | Our own people |
| Sessions | To stay signed in | Nobody |
| A question from the contact page: name, e-mail address, message | To answer it | Our own people, in the mailbox of `CONTACT_EMAIL`. The software keeps no copy |
| Birthdays: a name, a day and a month, and a year only when the family wants to tell the age | To congratulate somebody in the gazette | The family |
| The address of a phone at the push service, and which notifications somebody wants | To ring for what is new | Nobody. With `PUSH_PROVIDER=expo` a notification passes through Expo and Apple or Google: names of people, and never a text or a photo |
| Visits, only of who said yes: a random number, the kind of page, how it came in, how fast the page was | To see what works on the website | Our own people, as totals |
| How many people said yes and no to that, per day | To know how much the totals leave out | Our own people |

There are no medical data, no advertising, no cookies of other companies, and no content is used to train a model. Visitors are counted only after they say yes.

## How long
The worker looks every hour. The periods are settings, in days.

| What | Kept | Setting |
| --- | --- | --- |
| An account after the request to delete it | 30 | `ACCOUNT_DELETION_DAYS` |
| The ZIP with somebody's own data | 7 | `DATA_EXPORT_DAYS` |
| Deleted messages, deleted chat, settled reports, gazettes that were thrown away before approval | 30 | `RETENTION_DELETED_DAYS` |
| Sessions that ended | 30 | `RETENTION_SESSION_DAYS` |
| Links for a new password or to confirm an address | Until they are used or expire | fixed |
| Who got a reminder for which closing day | 30 | `RETENTION_DELETED_DAYS` |
| About what a phone rang already | 30 | `RETENTION_DELETED_DAYS` |
| The address of a phone | As long as it is signed in | fixed |
| Visits | 400 | `RETENTION_STATISTICS_DAYS` |
| Invitations that ended | 90 | `RETENTION_INVITATION_DAYS` |
| Audit log, support access, calls to translation and AI providers, messages of payment and print companies, requests about data, withdrawals | 730 | `RETENTION_LOG_DAYS` |
| Photos that are in no message and no gazette | 1 day | fixed |
| The uncut original of an edited photo | As long as the edited one is in a message, then 1 day | fixed |
| Everything else | As long as the account exists | |
| Payments | Not deleted by the software. Belgian accounting law asks for years; an accountant has to confirm how many | |

A deleted message that is in an approved gazette becomes an empty place. The gazette keeps its words, because it never changes after approval.

A chat message that was reported stays until an admin of the family settles the report.

## Counting visitors
- Nothing is counted and no cookie for it is set before somebody says yes. Saying no is one click as well, next to it and as large, and everything works the same.
- The cookie holds a random number. It is not linked to an account anywhere: when somebody makes an account, we store that a visitor did, and not who.
- The website sends the kind of page, such as `messages`, never its address, because that holds the id of a family. It sends that something broke, never what the error said.
- No internet address is stored with it. The limit on the number of requests keeps a hash of it for at most an hour.
- Changing your mind deletes what was counted. Without the cookie we cannot find it again, so a copy of somebody's data does not have it, and the end of an account does not touch it.
- Use and money are counted from what is in the database anyway: how many messages, never which.

## A copy of your data
`POST /me/data-requests` with `{"kind":"export"}`. The worker makes a ZIP, mails that it is ready, and it can be fetched for seven days after signing in. The page `/gegevens` and the app ask for it. In it:
- `lees-mij.html`: the messages, chat and photos to read, without internet and without a script.
- `bewaarblad.pdf`: one A4 that says what is in the file and from which day it is.
- `gegevens.json`: the profile, families and roles, messages and drafts, chat messages, translations of those, invitations, presents, payments with the withdrawal from them, print orders, birthdays this person wrote down, wishes for notifications, reports, sessions and activity. Only what this person made or is.
- `fotos/`: the photos this person sent, in full size. A photo from before full sizes were kept is at most 5000 pixels wide or high. An edited photo is in it twice: as it was sent and as it was made.
- `kranten/`: the finished gazettes of the families this person is in now. They hold words and photos of others, as they do on paper.

## The end of an account
`POST /me/data-requests` with `{"kind":"deletion","password":"..."}`. A mail tells it, and for 30 days nothing changes and it can be called off.

It is refused while others would be left without anybody in charge: the last owner of an account with other people in it, the last admin of a family, and the last owner of a care organization. The answer names them. It is checked again on the day itself; when somebody joined meanwhile, the account stays and a mail says so.

Then, in one step:
- An account with nobody else in it goes completely: families, recipients, messages, chat, gazettes, print orders and every file. Parcels that are at the printer already are not stopped.
- In families that stay: messages that are in no approved gazette are emptied and their photos deleted. Gazettes that were not approved yet and hold those messages are withdrawn. Chat messages are emptied. Messages in approved gazettes stay, signed "Verwijderd account"; the gazettes themselves keep the name that was printed.
- Of an edited photo in an approved gazette the printed part stays; the uncut original is deleted within the hour once it is a day old.
- Memberships, sessions, phones, mailed links, reminders, notifications, and invitations to this address are deleted.
- Birthdays stay, also when this person wrote them down, because they are of the family. The family removes the one of this person itself.
- Name, address, phone number and password are wiped. The empty row stays, so that what it points to stays whole.
- Nothing is charged to this person again. What a family paid for runs until the end of the period.
- A withdrawal stays for its own period, with the name and address in it, because it is a proof.
- Payments stay, without the customer number of the payment company. The person has to be deleted there as well, by hand for now.

Backups still hold the person until they are overwritten. See "Backup and restore" in `OPERATIONS.md` for what to do after a restore.

## Our own people
- Who runs the platform sees names, numbers and states, and hidden e-mail addresses. No page shows a message, a photo, a title or the chat.
- To see one family, they ask support access: a reason of at least ten characters, for 30 minutes, an hour or four hours. The database refuses anything longer, and refuses to change it afterwards.
- The admins of the family and the owner of the account get a mail at once with the name, the reason and the end. Everyone in the family finds it at `/gegevens` and in the app, also afterwards.
- It shows members, addresses, gazettes, orders, the subscription and payments. Never messages, photos or chat. Nothing can be changed with it.
- Starting, every look, and ending are in the audit log.

## Correcting
People change their own name, messages and chat, and admins change recipients, on the pages themselves. An approved gazette is corrected with a new version. An e-mail address cannot be changed yet.

## Before the first customer
- [ ] Privacy notice and terms, read by a lawyer. The drafts are in `apps/web/lib/legal-texts.ts`.
- [ ] How long questions stay in the mailbox of `CONTACT_EMAIL`. Nothing empties it.
- [ ] Records of processing, and processor agreements with hosting, mail, printing, payments, translation and AI.
- [ ] DPIA screening for care homes.
- [ ] How long payments have to be kept, and a way to remove them after that.
- [ ] The words of the question about the cookie, and the page that explains it.
- [ ] The periods above confirmed. They are proposals.
