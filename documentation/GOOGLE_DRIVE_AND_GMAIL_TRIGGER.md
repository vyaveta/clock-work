# Google Drive, Gmail trigger and Sent emails: how they work

Three additions that share one Google connection:

- **Google Drive** (node): find, read, create, share, move and trash files and folders.
- **Gmail Trigger** (trigger): starts a workflow when an email arrives that matches filters (sender, subject, words, attachments).
- **Sent emails** (page, `/emails`): every email the user's workflows sent from their Gmail, and the ones that could not be sent.

Sending mail is still the **Gmail** node (`GMAIL_NODE.md`). Nothing here costs money or needs an API key of your own: both Google APIs are free at their default limits, and the user signs in with Google. Don't switch on any paid "scaled" quota tier for the Google project.

## Set up Google once (you, the app owner)

The new features need two more permissions than sending with Gmail and using Sheets did, and both are **restricted** by Google:

| Feature | Permission asked | Google calls it |
| --- | --- | --- |
| Google Drive node | `https://www.googleapis.com/auth/drive` (the whole Drive) | restricted |
| Gmail Trigger, and the job campaign's [reply tracker](./JOB_REPLIES.md) | `https://www.googleapis.com/auth/gmail.readonly` | restricted |

In Google Cloud Console, for the project whose OAuth client is in `.env`:

1. **APIs & Services → Library**: enable **Gmail API** and **Google Drive API** (Sheets API too, if you haven't).
2. **OAuth consent screen → Data access**: add the `drive` and `gmail.readonly` scopes next to the ones already there.
3. Decide how the app is published, because Google treats restricted scopes strictly:
   - **Testing** with your own accounts as test users works at once. Google then expires every refresh token after **7 days**, so a Drive step or a Gmail trigger stops with "Google access expired" until its owner connects Google again.
   - **In production, unverified** has no 7 day expiry, but users see "Google hasn't verified this app" (they click **Advanced** to go on) and Google caps the app at **100 users**.
   - Going past that means Google's verification, which for restricted scopes includes a yearly security assessment, because the app's server reads Gmail and Drive. Personal use, testing and internal-company use are exempt. Start at <https://support.google.com/cloud/answer/9110914>.

Each user has to **connect Google again once** to grant the new permission. The panel at the top of the Drive step and the Gmail trigger does it in a popup and keeps what they granted before. A user who never adds these nodes is never asked.

The profile page shows what each connected Google account allows: `Gmail`, `Sheets`, `Drive`, `Reads mail`.

## Google Drive node

Group **Google** in the node picker. It has the usual input and output and the red **On error** output.

| Operation | What it does | Result (`{{drive.…}}` if the result is named `drive`) |
| --- | --- | --- |
| **Find files** | Searches by words in the name, kind (Docs, Sheets, Slides, PDFs, images, folders) and folder. Newest changes first, at most 1 to 100 (default 20). | `files` (each with `id`, `name`, `type`, `mimeType`, `size`, `modified`, `link`), `count` |
| **Read a file** | Returns the text of a Google Doc, Sheet (first tab, as CSV), Slides, PDF or text file. | `content`, `name`, `id`, `link`, `mimeType`, `truncated` |
| **Create a file** | Saves text as a Google Doc (from Markdown), a Google Sheet (from CSV), or a `.txt`, `.md`, `.csv`, `.json` or `.html` file, optionally in a folder. | `id`, `link`, `name` |
| **Create a folder** | Makes a folder, optionally inside another. | `id`, `link` |
| **Share a file** | Anyone with the link, or one person, as viewer, commenter or editor; Google can email them. | `link`, `id`, `sharedWith`, `role` |
| **Move or rename** | Puts a file in another folder and/or renames it. | `id`, `name`, `link` |
| **Move to trash** | Trashes the file. Drive keeps it for 30 days. | `id`, `name`, `trashed` |

Files and folders are picked with **Browse** (the user's own Drive, searchable) or by pasting a link or id: Docs, Sheets, Slides, file and folder links all work, and so does `root` or a "My Drive" link. A value can use variables (`{{item.link}}`). If a variable comes out empty the step stops with a message rather than act on the wrong place.

Rules worth knowing:

- Text and names are plain text: nothing is HTML-escaped.
- **Read** takes up to 200,000 characters (`truncated` says if there was more) and files up to 10 MB. Other Google file types, images and folders are refused with a clear message.
- **Create** accepts up to 200,000 characters.
- Changes (create, share, move, trash) are **never retried** automatically: a lost answer could otherwise create a second copy or share twice. Reads are retried when Google is busy.
- The step uses the user's own Drive, through the Google account they connected most recently with the Drive permission.
- In public copies of a workflow (Explore, forks) the file and folder fields are cleared, since they point into the author's Drive.

## Gmail Trigger

Group **Triggers**. It checks the user's Gmail on an interval and starts one run for each new email that matches. Reading mail needs the Gmail permission above.

### How it behaves

- **Only new mail counts.** When the workflow is saved with a configured trigger, it starts watching from that moment. Mail already in Gmail never starts a run. Changing a filter starts watching again from the save, so old mail can't suddenly run either.
- **One run per email, oldest first.** An email runs once, even if other settings change later. Up to 10 runs start per check; if more emails are waiting, the next check follows a minute later.
- **Checks are an interval, not instant**: every 5, 15 (default), 30 or 60 minutes, or 6 hours. A new email waits up to that long. The dialog shows about how many checks a month that is. There is no push delivery, because that would need a Google Pub/Sub topic, which is paid infrastructure.
- Running the workflow **by hand** uses the newest email that matches (so the steps after the trigger can be tried). It says so in the run's input.
- The trigger only watches once its dialog was saved. A node dropped on the canvas and never opened does nothing, so "no filters" is always a choice.

### Filters (all optional, combined with "and")

| Setting | Meaning |
| --- | --- |
| **From** | Email addresses and/or domains (`boss@acme.com, @client.org`). A domain matches its subdomains. Checked twice: in Gmail's search, then again on the real sender address, so a display name like `"boss@acme.com"` can't fool it. Up to 30. |
| **Subject has** | Any one of these words or phrases (up to 20). |
| **Mentions** | Words or phrases anywhere in the email, **any** or **all** of them. |
| **Does not mention** | Words or phrases the email must not have. |
| **Files attached** | Either, with files, or none. Pictures inside the email (a logo in a signature) don't count as files. |
| **Look in** | Inbox (default), the Primary tab only, or all mail except spam and trash. |
| **Only unread** | Skips emails already read. |
| **Sent to** (more options) | One of the user's addresses or aliases. |
| **Gmail search** (more options) | Anything Gmail's search box understands, for example `label:invoices larger:1M`. Added to the filters above. |

Gmail matches **whole words**: `invoice` does not find `invoices`. Add both if you need both.

**Show matching emails** in the dialog lists the user's five newest emails the filters would match, reading headers only and storing nothing, so filters can be tried before saving.

### Keep it safe

A workflow that answers email can trigger itself. Two switches, both **on** by default:

- **Skip emails you sent yourself** (`-from:me`). Turn it off to test by emailing yourself.
- **Skip out-of-office replies and bounces**: `Auto-Submitted: auto-replied`, `X-Autoreply`, `Precedence: auto_reply`, failed delivery notices and mail from `mailer-daemon` / `postmaster`. Notifications (`auto-generated`) still count.

Also: no more than **100 runs an hour** per workflow (the extra emails wait, and the dialog says so), and drafts and chats are never matched.

### What the steps after it get

The result (named `email` by default, change it in the dialog) holds:

`subject`, `body` (plain text; HTML emails are converted; cut at 20,000 characters), `fromEmail`, `fromName`, `from`, `replyTo` (the sender unless the email says otherwise), `to`, `cc`, `date` (ISO), `snippet`, `hasAttachments`, `attachmentNames`, `attachments` (`name`, `mimeType`, `size`), `link` (opens the conversation in Gmail), `threadId`, `id`, `labels`.

Attachment contents are not downloaded. The email's text becomes part of the run's input, so it shows in the run history and, as for every event, passes through Inngest.

Use **If / Else** on `{{email.fromEmail}}` or `{{email.subject}}` for anything the filters can't express, and **Google Drive → Create a file** with `{{email.body}}` to archive mail.

### What happens behind the scenes

Each trigger owns a chain of delayed Inngest events, the same design as the RSS trigger (`features/triggers/rss-trigger`):

1. On save, `armGmailTriggers` stores `{slot, since, checkpoint}` in `gmail_trigger_state` and sends a first `gmail/check.due` event.
2. `checkGmailTriggers` (Inngest function `check-gmail-trigger`, one check per trigger at a time, 3 retries) runs `checkGmailTrigger(nodeId, slot)` in one step. It lists ids with Gmail's `after:` search (looking back 30 minutes before the last check, so a late-delivered email isn't missed), skips ids it has already seen, downloads at most 25 messages, re-checks the sender, and sends a `workflow/execute` event for each match with the id `gmail-<node>-<message>`. Inngest drops a second event with the same id for 24 hours, so even a crash between sending and saving can't start a run twice.
3. It queues the next check **before** moving the stored slot. An event whose slot isn't the stored one ends at once, so a save in the middle of a check, or a leftover event, can't run two chains.
4. Errors (Google access expired, API off) are shown in the dialog and the chain goes on, waiting 2, 4, 8… intervals (at most 6 hours) after the second failure in a row. A banned owner's mail isn't read, but the chain keeps going. Removing the node deletes its state.

Gmail quota use is small: a check costs one list call plus one read per new email. The lists are capped at 1,000 emails per check window, and the dialog warns if that was ever hit.

## Sent emails page

`/emails` in the sidebar. It lists what the workflows sent through the **Gmail** node and the job campaigns, newest first: recipient, subject, workflow, time, files, and (from the second email on) how many emails were sent to the same address. Open one to read the text as it went out, copy it, open it in Gmail, search for its address, or jump to the run (and the step) that sent it. Failed ones show why.

Nothing new is stored for it: every run's history already keeps each email a step sent or tried to send (`ExecutionStep.email`). The page reads those rows, only for the signed-in user. Emails the user sends by hand in Gmail are not shown, and neither are emails from runs deleted from the history.

### Filters

All of them can be used together, and all of them live in the address of the page, so a filtered list can be bookmarked or shared. **Clear filters** empties every one of them except the order.

| Filter | What it does | Address |
| --- | --- | --- |
| Sent / Not sent | The tabs. Their counts follow every other filter. A cut-off email (see below) is under **All** only. | `status=sent` or `failed` |
| Search | A recipient, a part of one, or words of the subject. Capitals don't matter, and `%` and `_` are searched for as themselves. | `q` |
| Workflow | One workflow, or the job campaign emails. | `source` (a workflow id, or `campaign`) |
| Date | The days the email was sent: Today, Yesterday, Last 7 days, Last 30 days, This month, or a **From** and **To** day (both days are included, and one of them may be left empty). The days are counted in the viewer's own time zone, so "today" is the viewer's today and an email sent at 02:00 in India on the 18th belongs to the 18th. | `since`, `until` (`YYYY-MM-DD`) and `tz` (set by the page) |
| Same address | How many emails were sent to the same address: only once, 2 or more, 3 or more, 5 or more, 10 or more, or at least / at most / exactly / between any number. | `timesMin`, `timesMax` |
| Attachments | Only emails that carry files, or only those that don't. | `files=with` or `without` |
| Order | Newest first (the default), oldest first, or the most emailed address first, which keeps the emails to one address together. | `sort=oldest` or `most` |

How the **Same address** count works:
- It counts the emails that were really sent to the address, so an email that failed doesn't add to it. It covers every workflow and the campaign, over all time, and does not change with the other filters: it is a fact about the address. Each row shows it, and a failed email shows the count of its address too.
- Capitals and spaces around an address don't make a new address (`Hr@Acme.com ` is `hr@acme.com`). The Gmail node sends to exactly one address, so there is nothing to split.
- An email whose text was too long to keep is stored as a cut-off preview without a recipient. It can't be searched or counted, and it counts as an address that was never emailed.
- Emails from runs deleted from the history are not counted.

Anything in the address that makes no sense (a day that doesn't exist, a count of zero, an unknown time zone, an unknown order) is ignored, never an error. A range written backwards is turned round, so it still finds the emails in between. An unknown time zone means UTC.

The list is one SQL query (`getSentEmails`, with `prisma.$queryRaw`): every value from the address goes in as a parameter, and the order is picked from a fixed list, never written from the address. The count per address comes from the same query, from the signed-in user's own email steps. No column or table was added, so there is no migration. If one user ever has hundreds of thousands of emails, a stored lower-case recipient column with an index would be the next step.

## Code map

| Area | Files |
| --- | --- |
| Google connection | `features/google/access-token.ts` (token for a scope, refreshed on demand), `features/google/popup.ts`, `features/google/actions.ts`, `features/google/components/google-account-panel.tsx`, `features/executions/components/google-sheets/scope.ts` (all scope strings) |
| Drive node | `features/executions/components/google-drive/`: `config.ts` (settings, `parseDriveId`, outputs), `drive-api.ts` (every Drive call), `executor.ts`, `actions.ts` (Browse), `drive-field.tsx`, `dialog.tsx`, `node.tsx` |
| Gmail trigger | `features/triggers/gmail-trigger/`: `config.ts` (settings, `buildSearch`, sender rules), `parse.ts` (Gmail message to email), `gmail-api.ts`, `state.ts`, `poll.ts` (the check and the Inngest function), `arm.ts`, `actions.ts` (status, preview), `executor.ts`, `dialog.tsx`, `node.tsx` |
| Sent emails | `features/executions/lib/email-filters.ts` (what the address means, days in a time zone, the words on the filter buttons), `features/executions/server/sent-emails.ts` (the query), `features/executions/components/history/email-filters.tsx` (the bar), `email-filter-controls.tsx` (the date, same address, attachments and order panels), `sent-email-list.tsx`, `app/(dashboard)/(rest)/emails/page.tsx` |
| Database | `GmailTriggerState` and the node types `GOOGLE_DRIVE`, `GMAIL_TRIGGER` in `prisma/schema.prisma`; migration `20261211150000_google_drive_and_gmail_trigger` (run `npx prisma migrate deploy` on every database) |

New node types are registered in: `features/executions/lib/executor-registry.ts` (compile-enforced), `config/node-components.ts`, `components/layout/node-selector.tsx`, `features/executions/node-labels.ts`, `features/executions/components/history/meta.tsx`, `lib/workflow-variables.ts`. The trigger also needs `inngest/functions.ts` (allowed trigger types), `app/api/inngest/route.ts` (the function), `features/workflows/server/routers.ts` (arming on save), `features/workflows/server/summary.ts` and the trigger icons on workflow cards and Explore. `features/explore/server/public-data.ts` clears `driveFile`, `driveFolder`, `mailFrom`, `mailTo` and `mailSearch` from public copies.

## Limits at a glance

| | |
| --- | --- |
| Drive: files returned | 1 to 100 per search |
| Drive: text read or written | 200,000 characters; downloads up to 10 MB |
| Gmail trigger: interval | 5, 15, 30, 60 minutes or 6 hours |
| Gmail trigger: runs | 10 per check, 100 per hour per workflow |
| Gmail trigger: emails downloaded | 25 per check |
| Gmail trigger: senders / phrases | 30 / 20 each |
| Gmail trigger: body handed to a run | 20,000 characters |

## Trying it

With a Google account that is a test user of the project: connect Google in the Gmail trigger's dialog, set **From** to your own address, turn **Skip emails you sent yourself** off, save the workflow, then email yourself. The run appears within the interval. **Show matching emails** and a manual run both work before that.
