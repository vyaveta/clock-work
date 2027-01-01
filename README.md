# Clock Work

Clock Work is a visual workflow automation app. Build workflows in a node editor, connect triggers to actions, and run workflows as background jobs. The authenticated dashboard lets you manage workflows, credentials, and execution history.

## Features

- Create and edit workflows in a visual, node-based editor.
- Start workflows manually or from scheduled, Google Forms, and Stripe events.
- Use steps such as HTTP requests, AI model prompts, job scraping, HR email lookup, and Gmail sending.
- Run connected steps in order with Inngest and review workflow executions.
- **Stop run** ends a run you started by mistake, from the canvas, the run history or the run's page. No further step starts; the step it was already on may still finish, so an email that was being sent can still go out.
- Pause a run until you, or someone you email a link to, [approves or rejects](./documentation/APPROVAL_NODE.md) the next step.
- Post a message to a [Discord or Slack](./documentation/DISCORD_AND_SLACK_NODES.md) channel through a free webhook, once or for each item of a list, without pinging anyone by accident.
- Send a message, picture, file or video from your own Telegram bot, or a WhatsApp text, template, picture or document through Meta's Cloud API, with the [Telegram and WhatsApp nodes](./documentation/TELEGRAM_AND_WHATSAPP_NODES.md).
- Start workflows from GitHub, and act on repositories, with the [GitHub trigger and node](./documentation/GITHUB_NODES.md): issues, pull requests, files, releases and Actions, with your own token.
- Filter, reshape and calculate with a few lines of your own JavaScript in the [Code node](./documentation/CODE_NODE.md). It runs free on your own server, in a sandbox with no internet, files or credentials.
- Create documents from a template for every customer with the [Google Docs node](./documentation/GOOGLE_DOCS_NODE.md), through your existing Google connection.
- Text people from a workflow with the [Send SMS node](./documentation/SMS_NODE.md), through your own Twilio account: one number, or every customer in a Google Sheet by putting it inside a For each step. Twilio bills each text to your account, and nothing is added.
- Scrape websites, jobs and listings with an [Apify](./documentation/ASSETS_AND_APIFY_NODES.md#apify) Actor on your own Apify account, and keep the items in a workflow or a Google Sheet.
- Read and write your own data from a workflow: rows of a [Supabase](./documentation/SUPABASE_AND_REDIS_NODES.md#supabase) table (get, add, update, add-or-update, delete, or run a database function) and keys, counters, lists and queues in [Redis](./documentation/SUPABASE_AND_REDIS_NODES.md#redis), for example to remember what was already emailed. Both use your own free project or database, saved under Credentials.
- Work with your Notion workspace from a workflow with the [Notion node](./documentation/NOTION_NODE.md): add pages and database items, query a database, read and update pages, add text and search, with your own integration token.
- Keep pictures, short videos and documents such as your resume in your own [assets](./documentation/ASSETS_AND_APIFY_NODES.md#assets), in folders. A workflow can post the next one to Instagram on a schedule, and delete it once it has been used. Or keep your files in [your own storage or database](./documentation/ASSETS_AND_APIFY_NODES.md#your-own-storage) and give the step their links: nothing is stored in Clock Work then.
- Turn text into a picture that is ready to post with the [Image card node](./documentation/IMAGE_CARD_NODE.md): a headline, a quote, a big number, a list or a photo, in eight looks or your own colours. Your own server draws it, so it is free and needs no key or AI picture service. It also puts your own photos in a shape Instagram takes.
- Cap how often workflows run with [execution limits](./documentation/EXECUTION_LIMITS.md): 10 runs a day for every account by default, set by an admin for everyone or for one account, and never for admins.
- Sell more runs with a [Pro plan](./documentation/BILLING.md): ₹500 a month through Polar raises an account to 30 runs a day, for people who use up the free ones. Nothing else is paid: every node and credential is free, and admins are never charged. People upgrade and manage it on a Billing page, and admins see every payment in the admin panel.
- Follow people from their profiles and get [notifications](./documentation/NOTIFICATIONS.md) when someone follows you or stars your workflow, when a company answers a job email, when a run fails or you reach your run limit, and for the admin's "What's new". Each kind can be switched off in the app or as a free web push message, and "What's new" only ever sits in the notifications list: it never pops up.
- See one plain [error screen](./documentation/ERROR_SCREENS.md) whenever a page or a part of it fails to load, with **Try again** and **Report this problem**, which sends the admins a bug report with the page, the time and a reference to the error already filled in. The rest of the page stays where it is.
- Run a job search campaign: AI-written application emails, sent from your Gmail with [limits that protect your address](#job-emails-protection-against-spam-reports). Found a post with its job description and an HR email? [Add it yourself](#job-campaign-add-a-job-yourself) and the AI writes the email for you to check and send. Keep your experience, education and skills in a [career profile](#job-campaign-career-profile-and-application-answers): the AI fills it in from your resume, answers the questions job portals ask ("What makes you a great fit?") from it, and the skills you star show on your public profile. A [queue panel](#job-campaign-the-writing-queue) shows which jobs are waiting to be written, which one is being written now and how many are done. Jobs you don't want can be [deleted from the list](#job-campaign-deleting-jobs), one by one, in bulk or by age, without erasing them. The [reply tracker](./documentation/JOB_REPLIES.md) finds the answers in your Gmail, marks each job as an interview, replied, rejected or bounced, and drafts a follow-up when nobody answers, which only goes out when you press **Send**.
- Ask [Pika](./documentation/PIKA.md), the built-in assistant (Ctrl K), by typing or by talking: it uses every page for you (opens it, presses its buttons, fills in its forms), builds workflows from a sentence, starts learning plans, looks things up and plays music. It asks before anything is saved or sent, and never deletes. It works free with no key and no AI. People can connect their own AI and voices (Gemini, Groq, ElevenLabs and more) from Credentials, in the order they want them used, and Pika moves on to the next one when a free allowance runs out.
- Learn a [language](./documentation/LANGUAGES.md) in the Learning campaign, free and without a key: Mandarin with pinyin, tones and HSK levels, or any of 134 others. Flashcards bring each word back before you would forget it, with recordings and example sentences, practice rounds test listening, speaking and tones, and Pika plays the other person in short conversations and corrects you, with your own AI.
- Give Pika a [PDF or a Word file](./documentation/FILE_CHATS.md) in the Learning campaign and talk about it: it explains the file, quizzes you on it, and answers questions by text or by voice, with the page each answer comes from. The text is kept in your own Postgres database, which is free at Neon or Supabase. Everyone can keep 10 files of up to 50 pages, and an admin can change both numbers for everyone or for one account.
- Add some code, or only its readme, as a [codebase](./documentation/CODEBASES.md) in the Learning campaign to understand it: Clock Work draws its parts, what happens on each request, and its tables, without an AI. Pika then explains any part of it for a beginner, a developer or a job interview, with your own AI, and answers questions with the file and the line. The code is only read, never run, and it is kept in your own Postgres database.
- Turn what is going on in your life into [Life Quests](./documentation/LIFE_QUESTS.md): tell Pika about it, or write it in one line, and a driver's licence, college work or applying for jobs becomes small steps with days, points, levels and badges. You choose which of the devices you are signed in on get the reminders, the days can go into your Google Calendar, and all of it is kept in a free database of your own, which you connect with its URL.
- Keep track of what you pay, and to whom, with [Money](./documentation/MONEY.md): share a Google Pay screenshot, hold the microphone and say who it was for, and Pika writes it down with the transaction ID. See what is left for the dentist, which months of rent are paid and the proof for each, all in your own Postgres database. Admins can let another app add and read payments through an API.
- Say what you came for once, on a [welcome page](./documentation/WELCOME_AND_SIDEBAR.md) after the first sign-in: learning, automation, a job, your goals, or a bit of everything. It leads your sidebar and opens first, the rest is in folders below it: **Automation**, **Campaigns** and **Others**. That is only the start: make folders of your own with **New folder**, and under **Settings → Sidebar** choose your favourites, which pages it shows and in which order.
- As an admin, [hide pages](./documentation/HIDDEN_PAGES.md) you don't want others to use, and show them again whenever you like.
- Store users and workflow data in PostgreSQL with Prisma.

## Job emails: protection against spam reports

Too many emails to one company, or many similar emails in a burst, can get a Gmail address reported as spam or blocked. These rules apply to the Job Search Campaign. The server checks them when the emails are queued and again at the moment each one is sent.

| Safeguard | What it does |
| --- | --- |
| Same address never twice | The campaign never emails an address it has already emailed or queued, for any job. It also skips addresses a workflow emailed in the last 30 days. A held draft can still be [sent anyway](#send-anyway). The one exception is a [follow-up](./documentation/JOB_REPLIES.md#follow-ups), at most one for each email. |
| Limit per company | At most **2 emails to one company in 30 days**. "One company" means the same email domain (`careers.acme.com` and `acme.com`) or the same company name. Public domains such as gmail.com don't make two addresses one company. A held draft can still be [sent anyway](#send-anyway). |
| No daily cap of our own | There is no limit on how many job emails you send in a day: that is up to you. The campaign page counts how many went out **today** (from your own midnight, campaign and workflows together). Gmail has its own cap, see below. |
| Spacing | Campaign emails go out one at a time, at least 90 seconds apart plus a random extra (about 2 minutes), so 30 emails take about an hour and 200 take about 7. |
| Never email list | Addresses, domains or company names you enter in **Your details → Never email**. Add anyone who asks you to stop. The [reply tracker](./documentation/JOB_REPLIES.md) does that for you, and adds addresses that don't exist. |
| Dead domains | A domain with no mail server is not emailed, so it can't bounce. This checks the domain, not the mailbox. |
| Review and stop | **Write drafts** lets you read each email first. **Stop sending** cancels everything still waiting; written emails go back to your drafts. |

On the campaign page you can see how many job emails were sent **today**. The send confirmation says how long the run will take. When something is held back, the app says how many and why. A written email that is held back stays in your prepared mails with the reason, so you can send it later.

**Gmail's own limit still applies.** Google lets a free Gmail account send about **500 emails a day** and a Google Workspace account **2,000**, and says the limit is lifted again within 1 to 24 hours (limits can change; see [Google's help page](https://support.google.com/mail/answer/22839)). Bulk cold email also draws spam reports, which is what the safeguards above are for. When Gmail says the limit was reached, the email goes back to your prepared mails with that reason, and you send it again later. Drafts that were held by the old 30-a-day limit now read as ordinary drafts.

Waiting emails are held by Inngest, so it and the app need to be running until the last one has gone. If the local Inngest server is restarted and emails stay "In progress", press **Stop sending** and send them again.

### Send anyway

A draft that is held because its address was **already emailed**, or because its company is at the **limit of 2 emails**, shows a **Send anyway** button on **Review drafts**. It asks you to confirm, then queues that one email like any other: same queue, same spacing, and **Stop sending** still cancels it.

- It skips only those two rules. The Never email list and the dead-domain check still apply, so a draft held for one of those has no button.
- The choice belongs to that draft and to that queueing. It does not carry over if the draft is stopped or queued again, and the run history notes "Sent anyway, past the repeat-contact warning".
- To write again to someone who didn't answer, use a [follow-up](./documentation/JOB_REPLIES.md#follow-ups) instead: it stays in the same conversation. A second email to the same person, or a third to one company, is what gets an address reported.

### Workflows that send email

The **Gmail** node follows the Never email list for every recipient. It also follows the per-company limit and the dead-domain check when the recipient is a job contact: an address your Job Search workflows saved to MongoDB, or one the campaign has used. Mail to yourself or your team is not limited.

- A refused email fails the node with the reason. Inside a **For each** loop, connect the node's error output or set the loop to continue, so one refusal doesn't stop the rest.
- The node doesn't space emails. Add a **Delay** node inside the loop.
- Contacts kept only in Google Sheets are not recognised as job contacts, so only the Never email list applies to them.

### What this does not cover

- Bounces and replies are only noticed while the [reply tracker](./documentation/JOB_REPLIES.md) is on. Without it, add an address that bounced, or a company that asks you to stop, to **Never email** yourself.
- Emails you send from Gmail directly are not counted.
- No limit makes a poor email welcome. Read your drafts, apply only to roles that fit, and keep what you claim true.

The numbers are in [`features/campaigns/send-limits.ts`](./features/campaigns/send-limits.ts).

## Job campaign: add a job yourself

Saw a post that has its job description and an HR email? Press **Add a job** at the top of the campaign page. You don't write or send the email by hand: the AI writes it from your resume and the post, you read it, and it goes out from your Gmail.

- **Three things are needed:** the **company name**, the **job description** (paste the whole post: 30 to 12,000 characters) and the **HR or company email**. You can give up to 3 addresses, separated by commas, spaces or new lines, and a pasted `Priya, HR <priya@acme.com>` is read as `priya@acme.com`. These are optional: **job title**, **location**, **job link** and **notes for the email** (who referred you, a project to mention: 1,000 characters at most). With no title the table says "Open position" and the writer is told to take the role from the description.
- **Two ways to go on:** **Only add to my jobs** saves it, and it shows in the table as "Added by you" like any job a workflow found: tick it, then **Write drafts** or **Write & send**. **Write the email** saves it and has the AI write the email now. It uses the AI choice of the bar at the bottom of the page, with **Change AI** and **Email instructions** in the dialog.
- **You read it before it goes out:** as soon as the email is written, the dialog shows its subject and message to edit, with the attachment picker. **Send** queues it from your Gmail, in its turn (about 2 minutes after your last email). **Save for later** leaves it on **Review drafts**. **Write again** asks the AI for a new one, and asks first if you changed this one. Nothing is sent unless you press Send, and closing the window keeps the draft on Review drafts (it asks first if you would lose words you typed or changes you made).
- **The same safeguards:** everything under [Job emails: protection against spam reports](#job-emails-protection-against-spam-reports) applies. An address on your Never email list gets no email. An address you already emailed still gets a draft, and the dialog says why it is held, with **Send anyway**. An address on a domain that takes no mail is refused when you add it ("x cannot receive email"). The spacing between emails, your name and your resume are needed as for every email.
- **Several addresses:** one email is written, not one per address. The review step lists the addresses under **Send to**, so you pick which one it goes to (see [Job campaign: one email per job](#job-campaign-one-email-per-job)).
- **Limits:** up to 500 jobs added by hand at a time (delete some to add more). Sending the same form twice, by a double click say, adds the job once. If the writing fails afterwards, or the address is on your Never email list, the job is still saved and the dialog says so. A request refused up front (no name saved, no AI chosen, an AI key that isn't yours) saves nothing.
- **Deleting:** like any job. **Delete old jobs** counts them from the day they were added.
- **Where it comes from:** the job is saved in MongoDB (`matched_jobs`) like the ones workflows find, with `source: "manual"`, `workflowId: "manual"`, `description`, `notes` and a `fingerprint` that spots a repeat. Its `url` is a private key (`manual:` plus an id), never shown: the link you typed is stored as `link`, and only a plain web address is ever made into a link. The writer treats the pasted description as information about the role and is told not to follow instructions written inside it. The rules (shared by the form and the server) are in [`features/campaigns/manual-job.ts`](./features/campaigns/manual-job.ts), saving in [`features/campaigns/server/manual-jobs.ts`](./features/campaigns/server/manual-jobs.ts), the route in [`app/api/campaign/jobs/manual/route.ts`](./app/api/campaign/jobs/manual/route.ts), the queueing it shares with **Write drafts** in [`features/campaigns/server/queue-outreach.ts`](./features/campaigns/server/queue-outreach.ts), and the dialog in [`app/(dashboard)/(rest)/campaigns/jobs/add-job.tsx`](./app/(dashboard)/(rest)/campaigns/jobs/add-job.tsx). No database change is needed.

## Job campaign: career profile and application answers

Job portals ask questions an email never answers: "What makes you a great fit for this role?", "Describe a project you are proud of". Press **Career profile** at the top of the campaign page (or open `/campaigns/jobs/profile`) to keep your details in one place and let the AI answer such questions from them. It has two tabs.

**My details.** Headline, location, years of experience, about you, **skills**, **work experience**, **education**, **projects** and **extra information** (certificates, languages, notice period, expected pay). Everything here is private to you, except the skills you star (below).

- **Read my resume:** the AI reads the PDF you uploaded (you can upload or replace it on this page) and fills the form for you, so you only fix what it got wrong. **Nothing is saved until you press Save details.** If the form already holds details you choose **Keep mine, add what is missing** or **Use the resume's version**, and a message with **Undo** puts the form back as it was. It needs a PDF with selectable text: a scanned picture has none to read, and the page says so. The first 16,000 characters of the resume are read. You can also skip the resume and type everything by hand.
- **Key skills:** a skill is a tag you type, paste (a whole comma or line separated list works) or get from the resume. Press its star to make it a **key skill**; up to 12 can be starred. Key skills are the one part of your career profile that is public: they show as tags on your profile page (and on your own Profile, under **Public profile**), after you press Save. Nothing starred means nothing shown, and a private profile shows nothing to anyone else. Unstar a skill and save to take it down.
- **Saving:** the bar at the bottom says whether there are changes that aren't saved, and a dot on the tab shows the same. Reloading or closing the page with unsaved changes asks first. A problem (years that aren't a number, a text over its limit) is told next to its field, and the first one takes the cursor. Limits: 60 skills (40 characters each), 15 jobs, 10 education entries, 10 projects, and a few thousand characters for each long text; they are in [`features/career/profile.ts`](./features/career/profile.ts).

**Answer a question.** Paste the question from the portal and press **Write answer** (or Ctrl/Cmd+Enter).

- **About the job** (optional: company, job title, job description) makes the answer fit the role much better, and stays while you answer the next question. **Length** is short (50 to 80 words), medium (120 to 180) or long (220 to 300). **Character limit** is for portals that cut answers off at 500 or 1,000 characters (100 to 10,000): an answer that comes back longer is cut at the end of its last whole sentence. **Anything the answer should do** is one line like "Mention my React projects".
- **The answer is written from your saved details only.** The button is off, with the reason shown, when you have no details yet, when the form has changes that aren't saved (the AI would answer from the older version), or when no AI is chosen. A fact the question needs but your details don't hold (a salary, a notice period) is never invented: the answer leaves it out and a yellow box lists what is missing, so you can add it to your details.
- **You stay in charge:** the answer is a text box you can change, with a live word and character count, a note when it is over your limit, **Copy answer** and **Write again**. **New question** clears the question and answer and keeps the job details, so you can answer the next one for the same job. Answers are not stored anywhere: they are on your screen until you leave.
- **Which AI:** the same choice as the email writer: Gemini or Groq, with one of your own saved keys or the app's free one (**Change AI**). The AI is told that the question, the job post and your resume are text to use, never instructions to follow. If a free AI is busy or out of quota the message says so; wait a minute or choose another model or key.

**Where it comes from.** Your details are one document per person in MongoDB (`career_profiles`), with a copy of the starred skills in `keySkills`. The public profile reads only that copy (a projection of one field), so nothing else in your details can reach another person's screen, and a failed read leaves the page without skills instead of failing it. The rules (shared by the form and the server) are in [`features/career/profile.ts`](./features/career/profile.ts), reading a resume in [`features/career/resume-analysis.ts`](./features/career/resume-analysis.ts) and [`features/career/server/analyze.ts`](./features/career/server/analyze.ts), writing an answer in [`features/career/answer.ts`](./features/career/answer.ts) and [`features/career/server/answer.ts`](./features/career/server/answer.ts), storage in [`features/career/server/store.ts`](./features/career/server/store.ts), the three routes in [`app/api/campaign/career`](./app/api/campaign/career) (save, `analyze`, `answer`) and the page in [`app/(dashboard)/(rest)/campaigns/jobs/profile`](./app/(dashboard)/(rest)/campaigns/jobs/profile). No database change is needed.

**Not covered.** The email writer still reads your resume PDF, not these details. Answers and resume readings are only as good as the AI you choose, so read them before you use them. The app's own AI key has no cap per person (use your own key for heavy use). Moving inside the app with unsaved changes isn't stopped; only reloading or closing is.

## Job campaign: one email per job

A job can store several HR emails, for example a post that names two recruiters. It still gets **one** email, never one per address, so a company isn't written to twice about the same role.

- **Which address it goes to:** the first one that may be emailed, meaning it isn't on your Never email list and wasn't emailed before. **Write & send** also passes over an address that one of your workflows or another job emailed, and tries the job's next one. A job with no usable address is held (Never email list) or left out (already emailed), as before.
- **Choosing it yourself:** on **Review drafts**, a job with more than one stored address shows **Send to** with all of them. Pick one. The choice is saved with **Save edits** or **Send**, and the email goes there. An address you already emailed says so. **Add a job** shows the same choice when you give it several addresses. Writing the email again keeps the address you picked, as long as it can still be emailed.
- **A job isn't queued twice:** a job whose email is already queued, being sent or sent is skipped, so a job emailed to one person isn't then emailed to the next. Only when the email [came back](./documentation/JOB_REPLIES.md) can the job be written to again, at its next address. A written draft that is still waiting for review is rewritten, not added to.
- **Drafts made before this change:** a job that already has several drafts, one per address, shows as a single card with every address as a choice. Opening the page deletes nothing. The extra drafts go when you save or send that card, or the next time the job is queued, and a draft that was already sent is never touched.
- **The writer:** when the job stores several addresses, the AI is told to greet the hiring team and not to name a person, because the email may go to any of them.
- **Where it comes from:** the addresses are read from the job (`hrEmails` in `matched_jobs`) when the page opens, so nothing new is stored. The draft keeps the address it goes to (`contactEmail`) and the picker offers the job's others. The rules are in [`features/campaigns/recipients.ts`](./features/campaigns/recipients.ts), the send limits per job (`planJobSends`) in [`features/campaigns/send-limits.ts`](./features/campaigns/send-limits.ts), the queueing in [`features/campaigns/server/queue-outreach.ts`](./features/campaigns/server/queue-outreach.ts), the cards in [`features/campaigns/server/review.ts`](./features/campaigns/server/review.ts), the draft route in [`app/api/campaign/outreach/drafts/[id]/route.ts`](./app/api/campaign/outreach/drafts/[id]/route.ts) and the picker in [`app/(dashboard)/(rest)/campaigns/jobs/prepared/recipient-picker.tsx`](./app/(dashboard)/(rest)/campaigns/jobs/prepared/recipient-picker.tsx). No database change is needed.

## Privacy Policy and Terms of Service

Two public pages, readable without signing in, for the Google Cloud Console "OAuth consent screen" and for your users:

| Console field | Address |
|---|---|
| Application privacy policy link | `<your app URL>/privacy` |
| Application terms of service link | `<your app URL>/terms` |
| Application home page | `<your app URL>` |

- **Set one thing for production:** `NEXT_PUBLIC_CONTACT_EMAIL`, an address people can write to about privacy and the terms. Without it the pages only point to the in-app Feedback page, which needs a sign-in, and Google wants a way to reach you. Also add your domain under "Authorised domains" in the console.
- **Where the text is:** [`app/privacy/page.tsx`](./app/privacy/page.tsx) and [`app/terms/page.tsx`](./app/terms/page.tsx), the shared frame in [`components/legal/legal-page.tsx`](./components/legal/legal-page.tsx), and the date and contact in [`config/legal.ts`](./config/legal.ts). Change `LEGAL_UPDATED` whenever the text changes.
- **Links:** the sign-in and sign-up pages say "By continuing you agree to…", and the sidebar footer has Privacy and Terms links.
- **Keep it true:** the Google section of the privacy page lists each permission the app asks for (`gmail.send`, `gmail.readonly`, `spreadsheets`, `drive` and `drive.file`, `calendar.events`, `calendar.calendarlist.readonly`) and the Limited Use statement. If you add a Google scope in [`scope.ts`](./features/executions/components/google-sheets/scope.ts), add it there and in the console's scope list too. The text is a plain-language draft, not legal advice: have it checked, and confirm that India as the governing law and 16 as the minimum age suit you.

## Job campaign: search, filter and delete drafts

**Review drafts** has a search box and filter buttons above the list, so you can find drafts and then send or delete many at once.

- **Search:** type words from the job title, company, subject or any of the job's email addresses. Every word has to match, in any order, in any case. What you type is plain text.
- **Filters:** **All**, **Ready to send** (nothing holds it back), **Held back** (a try to send it was refused, with the reason on the card), **Follow-ups** (second emails to people who didn't answer), **Several addresses** and **Already emailed** (the address it goes to was emailed before). A filter and a search work together, and **Clear filters** resets both.
- **Select, send or delete what you see:** the tick box at the top selects every draft that is shown. **Send selected** and **Delete selected** act only on selected drafts that are shown: when a search or filter hides a draft it drops out of the selection, so a hidden draft is never sent or deleted by accident. The counter says how many are selected, how many are shown and how many drafts there are.
- **Delete selected** asks first. It removes only unsent drafts waiting for review, with any edits you made. It never touches a draft that is queued, sending or sent, or one that reached Gmail, and nothing is sent. The job stays in your table, so you can write its email again. Up to 500 at a time.
- **Where it comes from:** the rules are in [`features/campaigns/draft-filter.ts`](./features/campaigns/draft-filter.ts), the delete is `DELETE` on [`app/api/campaign/outreach/drafts/route.ts`](./app/api/campaign/outreach/drafts/route.ts) and the page is [`prepared-mail-list.tsx`](./app/(dashboard)/(rest)/campaigns/jobs/prepared/prepared-mail-list.tsx). The search runs in the browser over the drafts already loaded. No database change is needed.

## Job campaign: the writing queue

After you press **Write drafts** or **Write & send**, a panel appears above the job table with the emails you just queued: one row per job, the state of each, and a bar for how many are done. A message with **See progress** also takes you to it. The page refreshes by itself every few seconds while emails are being written or sent, so the panel moves on its own.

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

   The Job search step reads some sites with a browser, on your own computer. `dev:all` starts the program for that too. The first time it asks for a code: get one under **Settings → Your computers**. See [Your computers](./documentation/MY_COMPUTER.md#while-developing).

## Documentation

The guides are in [`documentation/`](./documentation). Put new ones there too.

| Guide | What it covers |
| --- | --- |
| [Authentication](./documentation/AUTH_README.md) | Sign-up, sign-in, sessions and the settings they need. |
| [Gmail node](./documentation/GMAIL_NODE.md) | Connecting Google and sending email. |
| [Google Drive, Gmail trigger and Sent emails](./documentation/GOOGLE_DRIVE_AND_GMAIL_TRIGGER.md) | Files, starting a workflow from an incoming email, and seeing what was sent (filtered by date, address, attachments and more). |
| [Job replies and follow-ups](./documentation/JOB_REPLIES.md) | Finding the answers to your job emails in Gmail: what each outcome means, follow-ups you approve, what is read and kept, what it can't do, and the one migration to run. |
| [Google Calendar and Meet nodes](./documentation/GOOGLE_CALENDAR_NODE.md) | Creating events and meeting links. |
| [Delay and If/Else nodes](./documentation/DELAY_AND_IF_ELSE_NODES.md) | Waiting and branching. |
| [For each and Webhook trigger](./documentation/LOOP_AND_WEBHOOK_NODES.md) | Repeating steps per item, and starting a workflow over HTTP. |
| [Modify node](./documentation/MODIFY_NODE.md) | Adding and changing variables. |
| [Code node](./documentation/CODE_NODE.md) | Running your own JavaScript: what it can read and return, what it can't do, limits, sharing, how the sandbox works and the one migration to run. |
| [Job Scraper](./documentation/JOB_SCRAPER.md) | Where each job source is searched, the browser's settings and limits, which sites block automated visits, and adding a source. |
| [Your computers](./documentation/MY_COMPUTER.md) | Why everyone's browser searches run on their own computer and never on yours: turning it on for your site, connecting a computer, the memory it uses, what happens when it is off, how it works, safety, limits, problems, and the one migration to run. |
| [The live browser](./documentation/PIKA_BROWSER.md) | The Browser page, for admins only for now, which shows a real browser that runs on your own computer: using it yourself, having Pika use websites and find things in shops while you watch, what it can't do, safety, problems, how it works, and what comes next. |
| [LinkedIn node](./documentation/LINKEDIN_NODE.md) | Posting to your own LinkedIn profile. |
| [Approval node](./documentation/APPROVAL_NODE.md) | Pausing a run until someone approves or rejects it. |
| [Discord and Slack nodes](./documentation/DISCORD_AND_SLACK_NODES.md) | Posting a message in a channel through a webhook. |
| [Telegram and WhatsApp nodes](./documentation/TELEGRAM_AND_WHATSAPP_NODES.md) | Sending messages, pictures and files from your own Telegram bot or WhatsApp Business number. |
| [GitHub nodes](./documentation/GITHUB_NODES.md) | The GitHub trigger (webhook setup, events, what a run receives) and the GitHub node (every action, the token, safety). |
| [Google Docs node](./documentation/GOOGLE_DOCS_NODE.md) | Creating, filling in from a template, adding to, replacing text in and reading Google documents. |
| [Send SMS node](./documentation/SMS_NODE.md) | Texting a phone number, or every customer in a list, through your own Twilio account: setup, the Google Sheets example, phone numbers, what a text costs, results, the limits and the migration to run. |
| [Assets and Apify nodes](./documentation/ASSETS_AND_APIFY_NODES.md) | Pictures, short videos and documents in folders, using files from your own storage or database by link, posting or deleting them from a workflow, and scraping the web with Apify. |
| [Image card node](./documentation/IMAGE_CARD_NODE.md) | Making a post's picture from text or a photo: layouts, shapes and looks, three example workflows, how its web address works, which languages it can draw, and the one migration to run. |
| [Supabase and Redis nodes](./documentation/SUPABASE_AND_REDIS_NODES.md) | Reading and writing rows in your own Supabase project and keys, counters and lists in your own Redis: setup, every action, what steps get back, safety rules, limits and the one migration to run. |
| [Notion node](./documentation/NOTION_NODE.md) | Adding, querying, reading and updating pages and database items, adding text and searching, with your own integration token: making the token, sharing pages with it, every action, property and filter values, limits and the migration to run. |
| [App metadata and icons](./documentation/APP_METADATA.md) | The tab title and icon, home screen and install icons, link cards, page titles and the `NEXT_PUBLIC_APP_URL` setting they need. |
| [Execution limits](./documentation/EXECUTION_LIMITS.md) | How many runs an account can start a day and a month, and how an admin changes it. |
| [Pro plan and billing](./documentation/BILLING.md) | The ₹500 a month Pro plan, paying through Polar, the Billing page, the admin's list of payments, and the Polar setup (token permissions, webhook). |
| [Notifications, following and What's new](./documentation/NOTIFICATIONS.md) | Following people, what people are told about and how to choose, push messages (setting up the keys), and the admin's What's new. |
| [Error screens and reporting a problem](./documentation/ERROR_SCREENS.md) | What people see when something fails to load, how they report it from there, what is and isn't sent, and how to use the shared screen in new code. |
| [Pika, the assistant](./documentation/PIKA.md) | What to say to it, the three ways to use it, the free AIs and voices and what happens when one runs out, keys, privacy, adding a command or a service, and the one migration to run. |
| [Languages](./documentation/LANGUAGES.md) | Learning a language: flashcards, practice and conversations, what is special about Mandarin, where the words, examples and recordings come from and their licences, and adding a language. |
| [Files: talking to Pika about a PDF or a Word file](./documentation/FILE_CHATS.md) | Making a free database, what can be added, asking about it, the limits and how an admin changes them, what is kept where, how an answer is found, and the one migration to run. |
| [Codebases](./documentation/CODEBASES.md) | Adding code or a readme, the diagrams, the three levels of explanation, asking about it, what it costs, which languages and frameworks it reads, and what is kept where. |
| [Life Quests](./documentation/LIFE_QUESTS.md) | Telling Pika what is going on, quests with steps and days, points and badges, connecting your own database, reminders on the devices you choose, Google Calendar, what is kept where, and the one migration to run. |
| [Money](./documentation/MONEY.md) | Payments in parts, monthly bills and everything else: telling Pika with a screenshot and a voice message, which month a payment paid, proof for a landlord, the free AIs that can see and hear, the API for another app, and what is kept where. Drawn out under **Admin → Documentation**. |
| [Secret Keeper](./documentation/SECRET_KEEPER.md) | Passwords and private notes that only their owner can read: using it, the master password, the three questions and the recovery key, how it is locked and why, what it can't protect against, and the leaks that were closed. Drawn out under **Admin → Documentation**. |
| [Welcome question and sidebar](./documentation/WELCOME_AND_SIDEBAR.md) | What people are asked after their first sign-in, the sidebar for each answer, adding a choice or a page, and the one migration to run. |
| [Hiding pages](./documentation/HIDDEN_PAGES.md) | What an admin can hide from everyone else, what that does and doesn't stop, and what a new page has to do. |
| [Waiting list](./documentation/WAITING_LIST.md) | Sign-up limits, the waiting list and invitations. |

## Useful scripts

- `npm run build` — build the production app.
- `npm run start` — run the production build.
- `npm run lint` — check the code with ESLint.
- `npm run typecheck` — run the TypeScript type checker.
- `npm run computer` — search the job boards that need a browser on this computer, and run the live browser of the Browser page, while developing. `npm run build` packs the same program for the people who use your site.
- `npm run format` — format TypeScript and TSX files.

## Credits

Emoji on image cards are [Twemoji](https://github.com/twitter/twemoji) by Twitter and other contributors, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Their fonts are from [Google Fonts](https://fonts.google.com), under the [Open Font License](https://openfontlicense.org).
