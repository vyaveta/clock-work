# Job replies and follow-ups

The **Reply tracker** on **Campaigns → Job Search** finds what comes back to your job emails in Gmail. It marks each job as an interview, replied, rejected or bounced, and drafts a short follow-up when nobody answers. **You read the follow-up and press Send. Nothing goes out by itself.**

It is free: no new service, no new key and no new package. Answers are sorted by plain word rules, so no AI reads them.

---

## Set up once (you, the app owner)

1. **Apply the database migration** `20261224120000_job_reply_notifications`. It adds two kinds of notification and changes no existing row:

   ```bash
   npx prisma migrate deploy
   ```

   Run it for the production database too. Until then everything works except those two notifications.

2. **Google:** the tracker needs the permission to read mail (`gmail.readonly`), the same one as the Gmail trigger. If that trigger works for you, there is nothing to do. If not, follow [Set up Google once](./GOOGLE_DRIVE_AND_GMAIL_TRIGGER.md#set-up-google-once-you-the-app-owner). While your Google project is in **Testing**, Google takes the permission back after 7 days. The tracker then says so and has a button to connect again.

3. **After deploying,** let Inngest sync the app if your host doesn't do that by itself, so it knows the new background task (`check-campaign-replies`).

---

## Using it

Press **Turn on**. The first time, Google asks if the app may read your email. After that the app looks:

- about once an hour, in the background,
- 10 minutes after each job email you send, because an address that doesn't exist sends the email back within minutes,
- when you open the campaign page and the last look is more than 15 minutes ago,
- when you press **Check now**,
- right before a follow-up goes out.

| Stage | What came back | What else happens |
| --- | --- | --- |
| **Interview** | They want to talk, name a time, or send a test | You get a notification |
| **Replied** | Any other answer from a person, and everything the rules aren't sure about | You get a notification |
| **Rejected** | They said no, or the job is gone | You get a notification. If they asked not to be contacted, the address goes on your **Never email** list |
| **Bounced** | The email couldn't be delivered, and why | You get a notification. An address that doesn't exist goes on your **Never email** list. If the job lists another address, tick the job and press **Write drafts**: it goes to that one |
| **Sent**, with *Automatic reply* under it | Only a machine answered: "out of office", "we received your application" | The app keeps looking. This doesn't count as an answer |

**Click a stage, or an answer in the panel,** to read its first words, open the conversation in Gmail, or say what really happened. What you choose there stays, even when more mail arrives. It is also the place to note that someone called you.

**Your Spam folder is searched too.** An answer that Gmail put there is marked like any other, and the app says where it is.

Answers older than two days are marked without a notification, so turning the tracker on doesn't announce weeks of them at once.

### Follow-ups

A follow-up is drafted when nobody has answered for **7 days**. You can change that to 3, 5, 10 or 14 days, or to never.

- It waits on **Review drafts** with a **Follow-up** label. Edit it, delete it or send it like any other draft.
- It is sent **in the same conversation**, with your first email quoted below it and no resume attached, as they have that already. If you change its subject, Gmail starts a new conversation, so it goes out as an email of its own.
- **Right before it goes out, the app looks in Gmail once more.** If they have answered by then, the follow-up is dropped.
- It is written by the AI that wrote the first email. That AI sees your first email without the signature, the job title and the company, and nothing else. When it can't be reached, the app uses words of its own and marks the draft **Written without AI**.
- **To get one sooner,** click the stage of the job and press **Write one now**.

Each email gets one follow-up at most, and one you delete isn't written again by itself. None is drafted when:

- you deleted the job, or the address or company is on your **Never email** list,
- the company already got [2 emails in 30 days](../README.md#job-emails-protection-against-spam-reports), follow-ups included,
- you wrote to them again yourself, from Gmail,
- it has been due for more than three weeks. Turning the tracker on doesn't bring back applications from months ago.

At most 5 are written at a time and 15 in a day, to stay inside a free AI plan. The rest follow at the next checks.

---

## What it can't do

- **The rules read English.** An answer in another language is usually marked **Replied**. One click corrects it.
- **They can be wrong.** They are careful with an interview or a no, and call the rest **Replied**.
- **An answer from somewhere else can be missed.** It is found in the same conversation, from the address you wrote to, or from the same company when it is about an application. A hiring system or job site (Greenhouse, Lever, Naukri) that writes a new email from its own address isn't recognised. Mark that job yourself.
- **Only emails of the campaign are tracked,** for 60 days after they, or their follow-up, went out. Emails that workflows send with the Gmail node are not.
- **One mailbox:** the Google account your job emails go out from, which is the one you connected last.
- **It hasn't been tried with a real mailbox here.** It was run from end to end against a stand-in for Gmail. For a first real test, add a job with a second address of your own, send it, answer it, and press **Check now**.

---

## What it reads and what it keeps

- **It asks Gmail for a list of new messages, which holds only their ids.** It opens the ones in the conversations of your job emails, from addresses and companies you wrote to, and notices from mail servers. It never opens anything else.
- **From a company you wrote to, it looks at the headers first.** A newsletter is recognised there and isn't opened. Other mail from that company is opened, and ignored when it isn't about an application.
- **For each answer it keeps** the outcome, the time, who wrote it, the first 280 characters, and the ids that open it in Gmail. These are stored with the email in MongoDB. Of messages that turned out to be something else it keeps only the id, so they aren't opened again.
- **A notification repeats the first words,** in your list and as a push message. Both can be switched off under **Settings → Notifications**.
- **No AI sees an answer,** and Pika's isn't told what it says either.
- **Turning it off** stops all of this. What was found stays. To take the permission away, use [your Google account](https://myaccount.google.com/permissions).

---

## How it works

**The background checks** are a chain of events (`campaign/replies.due`), one chain per person. Each check plans the next one:

| When | Next check |
| --- | --- |
| Normally | after an hour |
| Your last job email is more than 14 days old | after 3 hours |
| It couldn't read Gmail | after an hour, then twice as long each time, up to 6 hours |
| There is more mail to go through | after a minute |
| No email from the last 60 days is left to watch | none, until you send one |

Each event carries the time it is for (`slot`), and one that is out of date ends at once, so there is never a second chain. Sending an email or opening the page starts a chain that has stopped.

**What it costs in Inngest:** an hourly check is about 720 runs a month for each person who has it on, and a run counts as 2 executions. The [free plan](https://www.inngest.com/pricing) has 50,000 executions a month, so one person uses about 3% of it. When a free plan is used up it pauses; it isn't billed.

**One check** opens 50 messages at most. It remembers which ones it has opened and how far it got, so nothing is read twice and nothing is skipped. Only one check runs per person at a time.

**Reading an answer:** first your own email is cut away from below it, because that one asks for an interview. Then sentences that are about anyone ("shortlisted candidates will be called") are left out. What remains is compared with the rules for a no, an invitation and a closed job. In a message that a machine sent, only a clear yes or no counts.

**Reading a bounce:** the server's status code decides, and its words where there is no code. "No such address" and "no such domain" put the address on the **Never email** list. A full mailbox, a spam filter or a server that doesn't answer do not.

**Two jobs at one company:** an answer outside the conversation counts for the job it names, or else for the one you wrote about last.

**After connecting another Google account,** the conversations are looked up again in the new mailbox. What was found before stays.

## Code map

| File | What it holds |
| --- | --- |
| `features/campaigns/replies.ts` | The outcomes, which one wins, when a follow-up is due, and its limits |
| `features/campaigns/reply-text.ts` | Reading an answer: cutting off the quote, and the word rules |
| `features/campaigns/follow-up.ts` | Writing a follow-up: what the AI is told, the text without one, and the quote |
| `features/campaigns/server/delivery-failure.ts` | Reading a bounce |
| `features/campaigns/server/reply-scan.ts` | Which messages are opened, and which email each one answers |
| `features/campaigns/server/reply-check.ts` | One check from start to end, and when the next one is |
| `features/campaigns/server/reply-watch.ts` | The settings, the chain of checks, and what the campaign page shows |
| `features/campaigns/server/follow-ups.ts` | Which follow-ups are drafted, and their place in the conversation |
| `features/campaigns/server/reply-outcome.ts` | What a person says an email came to |
| `inngest/campaign-replies.ts`, `inngest/outreach.ts` | The background check, and the writing and sending of every campaign email |
| `app/api/campaign/replies/` | The settings, **Check now**, a person's choice, and **Write one now** |
| `app/(dashboard)/(rest)/campaigns/jobs/reply-tracker.tsx`, `reply-dialog.tsx` | The panel, and what opens when you click an answer |

**Where it is stored:** the answer is the field `reply` of an email in `outreach_drafts`. A follow-up is a draft of its own there, with `kind: "follow_up"` and `followsUp` (the first email). The settings, and how far the checks have got, are one document per person in `campaign_reply_watch`. No setup is needed for either.

**To change a word rule,** add the sentence that went wrong to `features/campaigns/replies.test.ts` first, then run:

```bash
npm run test:campaigns
```
