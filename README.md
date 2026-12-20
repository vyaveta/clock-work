# Clock Work

Clock Work is a visual workflow automation app. Build workflows in a node editor, connect triggers to actions, and run workflows as background jobs. The authenticated dashboard lets you manage workflows, credentials, and execution history.

## Features

- Create and edit workflows in a visual, node-based editor.
- Start workflows manually or from scheduled, Google Forms, and Stripe events.
- Use steps such as HTTP requests, AI model prompts, job scraping, HR email lookup, and Gmail sending.
- Run connected steps in order with Inngest and review workflow executions.
- Pause a run until you, or someone you email a link to, [approves or rejects](./documentation/APPROVAL_NODE.md) the next step.
- Post a message to a [Discord or Slack](./documentation/DISCORD_AND_SLACK_NODES.md) channel through a free webhook, once or for each item of a list, without pinging anyone by accident.
- Send a message, picture, file or video from your own Telegram bot, or a WhatsApp text, template, picture or document through Meta's Cloud API, with the [Telegram and WhatsApp nodes](./documentation/TELEGRAM_AND_WHATSAPP_NODES.md).
- Text people from a workflow with the [Send SMS node](./documentation/SMS_NODE.md), through your own Twilio account: one number, or every customer in a Google Sheet by putting it inside a For each step. Twilio bills each text to your account, and nothing is added.
- Scrape websites, jobs and listings with an [Apify](./documentation/ASSETS_AND_APIFY_NODES.md#apify) Actor on your own Apify account, and keep the items in a workflow or a Google Sheet.
- Read and write your own data from a workflow: rows of a [Supabase](./documentation/SUPABASE_AND_REDIS_NODES.md#supabase) table (get, add, update, add-or-update, delete, or run a database function) and keys, counters, lists and queues in [Redis](./documentation/SUPABASE_AND_REDIS_NODES.md#redis), for example to remember what was already emailed. Both use your own free project or database, saved under Credentials.
- Keep pictures, short videos and documents such as your resume in your own [assets](./documentation/ASSETS_AND_APIFY_NODES.md#assets), in folders. A workflow can post the next one to Instagram on a schedule, and delete it once it has been used.
- Cap how often workflows run with [execution limits](./documentation/EXECUTION_LIMITS.md): 10 runs a day for every account by default, set by an admin for everyone or for one account, and never for admins.
- Sell more runs with a [Pro plan](./documentation/BILLING.md): ₹500 a month through Polar raises an account to 30 runs a day, for people who use up the free ones. Nothing else is paid: every node and credential is free, and admins are never charged. People upgrade and manage it on a Billing page, and admins see every payment in the admin panel.
- Follow people from their profiles and get [notifications](./documentation/NOTIFICATIONS.md) when someone follows you or stars your workflow, when a run fails or you reach your run limit, and for the admin's "What's new". Each kind can be switched off in the app or as a free web push message, and "What's new" only ever sits in the notifications list: it never pops up.
- See one plain [error screen](./documentation/ERROR_SCREENS.md) whenever a page or a part of it fails to load, with **Try again** and **Report this problem**, which sends the admins a bug report with the page, the time and a reference to the error already filled in. The rest of the page stays where it is.
- Run a job search campaign: AI-written application emails, sent from your Gmail with [limits that protect your address](#job-emails-protection-against-spam-reports). A [queue panel](#job-campaign-the-writing-queue) shows which jobs are waiting to be written, which one is being written now and how many are done. Jobs you don't want can be [deleted from the list](#job-campaign-deleting-jobs), one by one, in bulk or by age, without erasing them.
- Store users and workflow data in PostgreSQL with Prisma.

## Job emails: protection against spam reports

Too many emails to one company, or many similar emails in a burst, can get a Gmail address reported as spam or blocked. These rules apply to the Job Search Campaign. The server checks them when the emails are queued and again at the moment each one is sent.

| Safeguard | What it does |
| --- | --- |
| Same address never twice | The campaign never emails an address it has already emailed or queued, for any job. It also skips addresses a workflow emailed in the last 30 days. A held draft can still be [sent anyway](#send-anyway). |
| Limit per company | At most **2 emails to one company in 30 days**. "One company" means the same email domain (`careers.acme.com` and `acme.com`) or the same company name. Public domains such as gmail.com don't make two addresses one company. A held draft can still be [sent anyway](#send-anyway). |
| No daily cap of our own | There is no limit on how many job emails you send in a day: that is up to you. The campaign page counts how many went out **today** (from your own midnight, campaign and workflows together). Gmail has its own cap, see below. |
| Spacing | Campaign emails go out one at a time, at least 90 seconds apart plus a random extra (about 2 minutes), so 30 emails take about an hour and 200 take about 7. |
| Never email list | Addresses, domains or company names you enter in **Your details → Never email**. Add anyone who asks you to stop. |
| Dead domains | A domain with no mail server is not emailed, so it can't bounce. This checks the domain, not the mailbox. |
| Review and stop | **Write drafts** lets you read each email first. **Stop sending** cancels everything still waiting; written emails go back to your drafts. |

On the campaign page you can see how many job emails were sent **today**. The send confirmation says how long the run will take. When something is held back, the app says how many and why. A written email that is held back stays in your prepared mails with the reason, so you can send it later.

**Gmail's own limit still applies.** Google lets a free Gmail account send about **500 emails a day** and a Google Workspace account **2,000**, and says the limit is lifted again within 1 to 24 hours (limits can change; see [Google's help page](https://support.google.com/mail/answer/22839)). Bulk cold email also draws spam reports, which is what the safeguards above are for. When Gmail says the limit was reached, the email goes back to your prepared mails with that reason, and you send it again later. Drafts that were held by the old 30-a-day limit now read as ordinary drafts.

Waiting emails are held by Inngest, so it and the app need to be running until the last one has gone. If the local Inngest server is restarted and emails stay "In progress", press **Stop sending** and send them again.

### Send anyway

A draft that is held because its address was **already emailed**, or because its company is at the **limit of 2 emails**, shows a **Send anyway** button on **Review drafts**. It asks you to confirm, then queues that one email like any other: same queue, same spacing, and **Stop sending** still cancels it.

- It skips only those two rules. The Never email list and the dead-domain check still apply, so a draft held for one of those has no button.
- The choice belongs to that draft and to that queueing. It does not carry over if the draft is stopped or queued again, and the run history notes "Sent anyway, past the repeat-contact warning".
- Use it for a real follow-up. A second email to the same person, or a third to one company, is what gets an address reported.

### Workflows that send email

The **Gmail** node follows the Never email list for every recipient. It also follows the per-company limit and the dead-domain check when the recipient is a job contact: an address your Job Search workflows saved to MongoDB, or one the campaign has used. Mail to yourself or your team is not limited.

- A refused email fails the node with the reason. Inside a **For each** loop, connect the node's error output or set the loop to continue, so one refusal doesn't stop the rest.
- The node doesn't space emails. Add a **Delay** node inside the loop.
- Contacts kept only in Google Sheets are not recognised as job contacts, so only the Never email list applies to them.

### What this does not cover

- The app doesn't read bounces or replies. When an email bounces or a company asks you to stop, add it to **Never email**.
- Emails you send from Gmail directly are not counted.
- No limit makes a poor email welcome. Read your drafts, apply only to roles that fit, and keep what you claim true.

The numbers are in [`features/campaigns/send-limits.ts`](./features/campaigns/send-limits.ts).

## Job campaign: the writing queue

After you press **Write drafts** or **Write & send**, a panel appears above the job table with the emails you just queued: one row per job and address, the state of each, and a bar for how many are done. A message with **See progress** also takes you to it. The page refreshes by itself every few seconds while emails are being written or sent, so the panel moves on its own.

| State | Meaning |
|---|---|
| Waiting | Queued; the AI has not started on it. Emails are written one after another, in the order shown. |
| Writing… | The AI is writing this one now. |
| Draft ready | Written and saved. It is on **Review drafts**, and the panel offers a **Review drafts** button as soon as the first one is ready. |
| Waiting to send, Sending…, Sent | **Write & send** only: written, then sent one at a time with gaps between them. |
| Failed | The reason is shown under the job. |

- **Open and closed:** the list opens while emails are being written, and when you queue more. It keeps the email being written in view until you scroll it yourself. **Hide jobs** and **Show jobs** switch it. A finished queueing opens closed, with a **Close** button, and comes back when you queue more.
- **One queueing at a time:** the panel shows your latest queueing, plus any that was still going when it was queued, so the numbers don't jump. An earlier one that was already over is left out. Its drafts are on **Review drafts** and its jobs show their stage in the table. A finished queueing leaves the panel 15 minutes after its last change.
- **Long queueings:** the counts cover every email, but the list shows up to 200 of them. It keeps what needs a look (writing, failed, sending), then what is waiting, then the most recent finished ones, and says how many it shows.
- **Only what you queued from now on:** emails queued before this panel existed are not shown. Sending drafts from **Review drafts** is that page's business, so sending them doesn't open or keep this panel. A draft that comes back from there held or failed is a change, though, so the panel can show again for a few minutes with the reason.
- **Where it comes from:** each press of the button gets one `batchId`, stored on each draft in MongoDB (`outreach_drafts`) with `task`, `queuedAt`, `queueOrder` and `phase` (`waiting`, `writing`, `written`). The background writer sets `phase` as it works; a failure to note it never fails the email. The rules are in [`features/campaigns/queue.ts`](./features/campaigns/queue.ts), the query in [`features/campaigns/server/queue.ts`](./features/campaigns/server/queue.ts) and the panel in [`app/(dashboard)/(rest)/campaigns/jobs/email-queue.tsx`](./app/(dashboard)/(rest)/campaigns/jobs/email-queue.tsx). No database change is needed. The query has no index; it reads one person's drafts of the last 12 hours, which is fine for thousands of drafts.

## Job campaign: deleting jobs

Jobs that don't fit can be taken off the campaign's job table. **Deleting hides a job; it does not erase it.**

- **One job:** the bin on its row. **Several:** tick them and press **Delete** in the bar at the bottom. The tick box in the table header selects the page, and a link offers to select every job in the current tab. Deleting several asks first, and says how many of them are ready to email or have a draft waiting.
- **Old jobs:** **Delete old jobs**, above the table, asks for a number of days (1 to 3,650, with 7, 14, 30, 60 and 90 as shortcuts) and deletes the jobs last found more than that many days ago, counted from the **Found** column. It shows how many jobs that is before anything happens. **Keep jobs I have already emailed** is ticked unless you untick it. It covers every job of your campaign workflows, not only the ones the table shows.
- **Undo:** after a delete, a message with **Undo** stays for 10 seconds and brings back exactly the jobs that delete removed.
- **Not while emailing:** a job whose email is waiting to go out or is being written or sent can't be deleted. The message says how many were kept. Press **Stop sending** first if you want them gone.
- **Hidden, not erased:** a deleted job stays in MongoDB with a `deletedAt` time, so a job search that finds the same listing again doesn't bring it back, and its address still counts as emailed for the safeguards above. Its drafts stay on **Review drafts** and can still be sent. Nothing in the app lists deleted jobs; to show one again, remove its `deletedAt` field.

## Tech stack

Next.js, React, TypeScript, tRPC, Prisma, PostgreSQL, Inngest, Better Auth, and React Flow.

## Run locally

Requirements: Node.js, npm, and a PostgreSQL database.

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a local `.env` file with the database and authentication settings. See [the authentication guide](./documentation/AUTH_README.md) for the required authentication variables. Add provider keys and service credentials for the integrations you want to use. Push messages need a pair of free VAPID keys: see [the notifications guide](./documentation/NOTIFICATIONS.md#setting-up-push-once). Without them everything still works, only push is off.

3. Generate the Prisma client and apply migrations:

   ```bash
   npx prisma generate
   npx prisma migrate deploy
   ```

4. Start the app and Inngest development server:

   ```bash
   npm run dev:all
   ```

   The app is available at [http://localhost:3000](http://localhost:3000). Alternatively, run `npm run dev` and `npm run inngest:dev` in separate terminals.

## Documentation

The guides are in [`documentation/`](./documentation). Put new ones there too.

| Guide | What it covers |
| --- | --- |
| [Authentication](./documentation/AUTH_README.md) | Sign-up, sign-in, sessions and the settings they need. |
| [Gmail node](./documentation/GMAIL_NODE.md) | Connecting Google and sending email. |
| [Google Drive, Gmail trigger and Sent emails](./documentation/GOOGLE_DRIVE_AND_GMAIL_TRIGGER.md) | Files, starting a workflow from an incoming email, and seeing what was sent (filtered by date, address, attachments and more). |
| [Google Calendar and Meet nodes](./documentation/GOOGLE_CALENDAR_NODE.md) | Creating events and meeting links. |
| [Delay and If/Else nodes](./documentation/DELAY_AND_IF_ELSE_NODES.md) | Waiting and branching. |
| [For each and Webhook trigger](./documentation/LOOP_AND_WEBHOOK_NODES.md) | Repeating steps per item, and starting a workflow over HTTP. |
| [Modify node](./documentation/MODIFY_NODE.md) | Adding and changing variables. |
| [LinkedIn node](./documentation/LINKEDIN_NODE.md) | Posting to your own LinkedIn profile. |
| [Approval node](./documentation/APPROVAL_NODE.md) | Pausing a run until someone approves or rejects it. |
| [Discord and Slack nodes](./documentation/DISCORD_AND_SLACK_NODES.md) | Posting a message in a channel through a webhook. |
| [Telegram and WhatsApp nodes](./documentation/TELEGRAM_AND_WHATSAPP_NODES.md) | Sending messages, pictures and files from your own Telegram bot or WhatsApp Business number. |
| [Send SMS node](./documentation/SMS_NODE.md) | Texting a phone number, or every customer in a list, through your own Twilio account: setup, the Google Sheets example, phone numbers, what a text costs, results, the limits and the migration to run. |
| [Assets and Apify nodes](./documentation/ASSETS_AND_APIFY_NODES.md) | Pictures, short videos and documents in folders, posting or deleting them from a workflow, and scraping the web with Apify. |
| [Supabase and Redis nodes](./documentation/SUPABASE_AND_REDIS_NODES.md) | Reading and writing rows in your own Supabase project and keys, counters and lists in your own Redis: setup, every action, what steps get back, safety rules, limits and the one migration to run. |
| [App metadata and icons](./documentation/APP_METADATA.md) | The tab title and icon, home screen and install icons, link cards, page titles and the `NEXT_PUBLIC_APP_URL` setting they need. |
| [Execution limits](./documentation/EXECUTION_LIMITS.md) | How many runs an account can start a day and a month, and how an admin changes it. |
| [Pro plan and billing](./documentation/BILLING.md) | The ₹500 a month Pro plan, paying through Polar, the Billing page, the admin's list of payments, and the Polar setup (token permissions, webhook). |
| [Notifications, following and What's new](./documentation/NOTIFICATIONS.md) | Following people, what people are told about and how to choose, push messages (setting up the keys), and the admin's What's new. |
| [Error screens and reporting a problem](./documentation/ERROR_SCREENS.md) | What people see when something fails to load, how they report it from there, what is and isn't sent, and how to use the shared screen in new code. |
| [Waiting list](./documentation/WAITING_LIST.md) | Sign-up limits, the waiting list and invitations. |

## Useful scripts

- `npm run build` — build the production app.
- `npm run start` — run the production build.
- `npm run lint` — check the code with ESLint.
- `npm run typecheck` — run the TypeScript type checker.
- `npm run format` — format TypeScript and TSX files.
