# Execution limits

Clock Work counts how many times each person's workflows run, **per day and per month**, and stops starting new runs once a limit is reached. **Admins set the limits**, for everyone at once or for one account. **Admins themselves are never limited.**

Until an admin changes it, every account that is not an admin may run workflows **10 times a day**, with **no monthly limit**. An account on the **Pro plan** ([Pro plan and billing](./BILLING.md)) follows its own numbers instead: **30 times a day**, with no monthly limit.

Nothing here costs anything and nothing needs setting up: the limits live in the app's own database and are checked by the app. See [Setting up on a server](#setting-up-on-a-server) for the one migration.

How many PDF and Word files people can keep to talk to Pika about is a separate limit, set in the same place: see [Files](./FILE_CHATS.md#for-admins).

---

## What counts as an execution

One **execution** is one run of a workflow, however it was started: the **Execute** button, a **Schedule**, a **Webhook**, a Google Forms or Stripe event, or a Gmail, Google Sheets or RSS trigger.

| Counts | Does not count |
| --- | --- |
| A run, from the moment it starts, however it ends: finished, failed or cancelled | A run that was **refused** because a limit was reached (it is only noted, see [When a limit is reached](#when-a-limit-is-reached)) |
| A whole **For each** loop, with any number of items, as **one** run | Each item of a loop, each retry of a step, and the time a run waits in a **Delay** or **Approval** step |
| | Emails sent by the **Job Search campaign**. They have their own [protection against spam reports](../README.md#job-emails-protection-against-spam-reports) |
| | Opening, editing or saving a workflow, and looking at the history |

- **A day is a UTC day**: it runs from 00:00 to 24:00 UTC, and a month from the 1st at 00:00 UTC. Everyone's count starts again at the same moment, whatever their time zone. The sidebar shows the reset time on the viewer's own clock (a day ends at the viewer's time for midnight UTC); the messages the server writes say "midnight UTC".
- The count is read from the **run history**, so **deleting a workflow does not give runs back**: its past runs stay in the history (without a workflow name), and they stay counted.
- A run counts the moment it starts, so a run that is still waiting for an approval is already counted.

---

## For people who run workflows

### Where you see your limits

- **The sidebar** (bottom, above your name) has an **Executions** card: **Today** and **This month**, with a bar for each limit you have. The bar turns amber from 80% and red when the limit is reached, and the card then says when it counts from zero again. A limit of **0** says running workflows is switched off for your account. Click the card to open **Executions**. The card is hidden while the sidebar is folded to icons.
- The card shows a **Pro** tag on a Pro account, and an **Upgrade** link on a free account that Pro would give more runs a day, once 80% of today's runs are used. It links to **Billing**.
- **Executions** shows an amber banner, **Execution limit reached**, while one of your limits is used up. When a day's runs ran out and Pro would give more, it offers **See Pro**.
- Admins see only a count and "Admins have no limit". An account with no limit at all sees "No limit applies to you".

### When a limit is reached

Nothing is queued for later. What happens depends on how the run was started:

| Started by | What happens |
| --- | --- |
| The **Execute** button | Nothing starts. A message says which limit was reached and when it resets. |
| A **webhook** call | The caller gets **HTTP 429** with a `Retry-After` header (seconds until the limit resets) and a message such as `The daily limit of 10 executions has been reached. It resets at midnight UTC, in about 5 hours.` Nothing starts. |
| A **Schedule**, a **Gmail**, **Google Sheets** or **RSS** trigger, a **Google Forms** or **Stripe** event | The run starts and **stops at once**, before any step runs. The trigger has done its job, so that event is **not offered again later**: a schedule ticks on to its next time, and an email, row or article a trigger already handed over does not start a run when the limit resets. |

Runs that were skipped are not failures. Each workflow gets **one note a day** in **Executions** (a cancelled entry whose message starts with "Skipped."), however many of its runs were skipped, so a schedule that fires every minute cannot fill the history.

The owner is told once for each day or month: a **Run limit reached** [notification](./NOTIFICATIONS.md) (in the app, and as a push message if they allow it) says which limit was reached and when it resets. Switching it off for yourself is a choice in **Settings → Notifications**.

A run that **has already started** is never stopped by a limit: it finishes, including every loop item, retry and the wait for an approval.

When both a day and a month are used up, the message names the **monthly** limit, because waiting for tomorrow would not help.

---

## For admins

Open **Admin panel**. Three places:

### Everyone: the defaults

The **Execution limits** card sets the numbers for every account that has not been given its own. The title shows the current numbers, such as "Free: 10 a day · no monthly limit" and "Pro: 30 a day · no monthly limit". There are two groups of fields: **Free accounts**, and **Pro accounts** for accounts on the [Pro plan](./BILLING.md). **Pro accounts always get at least what free accounts get**, so paying can never make things worse: where Pro is typed lower, the card says Pro will get the free number.

- **Per day** and **Per month** take a whole number from **0** to **1,000,000**. Tick **No limit** to have none for that period.
- **0** switches running workflows **off**. It does not reset by itself, so the app says so (an amber note appears under the card while a field is 0).
- Press **Save limits**. It takes effect for the next run, and today's runs so far are counted, so lowering the daily limit below what was used stops further runs today, and raising it lets more start at once.
- If some accounts have their **own** limits, a checkbox appears: **Also remove the limits set for N accounts, so these numbers apply to everyone.** Leave it off and those accounts keep theirs. Tick it and every account follows the numbers you saved.

### One account: its own limits

In the account list, open an account's **⋯** menu and choose **Execution limits…**. For **Per day** and **Per month** pick:

- **Same as everyone (N)**: follow the defaults, including later changes to them. For an account on Pro it reads **Same as Pro accounts (N)**, and follows the Pro numbers.
- **Only [a number]**: this account's own limit. Focusing the number box picks this option.
- **No limit**.

The dialog also shows how much the account has used so far. Admin accounts cannot be given limits (they never have any).

### Seeing who runs what

The account list has an **Executions** column: runs today ("12 / 50 today", amber once the limit is reached) and this month. A small tag says **No limits** for an admin and **Own limits** for an account whose numbers are set by hand. Only counts are shown, never what is inside anyone's workflows.

---

## How it works

- A limit is checked **when the run starts**, inside the run itself (the first step that claims the run in the history). This is the one place every trigger passes through, so no trigger can skip it. The **Execute** button and the webhook also check **before** they send the run, so the person gets the answer at once instead of a run that stops by itself; the run then checks again when it starts.
- **Two runs starting at the same moment cannot both take the last place.** For an account that has a limit, counting and claiming the run happen together while that account is locked (a Postgres advisory lock, held for the length of one short transaction). Admins and accounts with no limits skip the lock.
- Claiming is **idempotent**: if Inngest runs the same step again, the run is not counted twice.
- If the database cannot be reached during the check, the run is **not started** and Inngest tries again. A limit never turns into "no limit" because of an error.
- An account's own number is saved as nothing (`NULL`) when it follows the defaults, and **-1** means "no limit". Admins are never limited, whatever is saved for them.
- **Whose numbers apply**, strongest first: an admin has none; then the account's **own** number for that period (an admin set it, so it wins over the plan); then the **Pro** numbers if the account is on Pro; then the free defaults. The two periods are decided separately. A free account with its own daily limit is not told that Pro would give it more, because it would not.
- Whether an account is on Pro is read from the account's own record (`proUntil`), never from Polar, so **starting a run never waits for the payment service**.

### Known limits

- A skipped run still uses **two Inngest steps**, and a schedule keeps ticking after the limit is reached. The limit protects your workflows and the services they call, not your Inngest plan.
- Runs that a trigger had already handed over are not retried when a limit is reached (see the table above). Raising the limit does not bring them back.
- Counting reads the run history. If a feature that **deletes history** is ever added, counting has to change with it, or deleting history would hand runs back.

---

## Setting up on a server

1. Run **`npx prisma migrate deploy`** on every database. Migration `20261217220000_execution_limits` adds `dailyExecutionLimit` and `monthlyExecutionLimit` to the user table, and `defaultDailyExecutions` (10) and `defaultMonthlyExecutions` (-1, no limit) to the app settings. It touches no rows. Migration `20261217231500_pro_plan_and_payments` adds the Pro numbers, `proDailyExecutions` (30) and `proMonthlyExecutions` (-1, no limit), to the app settings (the rest of that migration is for [billing](./BILLING.md)).
2. **From the moment the app is deployed, every account that is not an admin is limited to 10 runs a day.** To start with other numbers, change the defaults in **Admin panel**, **Execution limits** straight after deploying.
3. Make sure the accounts that should be unlimited are admins.

---

## Code map

| File | What it holds |
| --- | --- |
| `features/executions/limits.ts` | The rules, as plain functions the server and the screens share: defaults (free and Pro), which numbers an account follows (`limitsFor`, `proLimits`), UTC days and months, which limit blocks a run, the messages |
| `lib/execution-limits.ts` | The database side: reading and saving the defaults and each account's limits, counting, and the locked claim of a run. It never imports the payment code |
| `features/executions/server/history.ts` | Starting a run in the history, and the one-a-day "skipped" note |
| `inngest/functions.ts` | Where every run claims its place (and is skipped when it cannot) |
| `features/workflows/server/routers.ts`, `app/api/webhooks/incoming/…/route.ts` | The early answer for the Execute button and for webhook callers |
| `features/executions/server/routers.ts` | `executions.usage`, which the sidebar card reads |
| `features/admin/` | The defaults card, the per-account dialog and the Executions column; the admin calls `setExecutionDefaults` and `setUserExecutionLimits` |
| `components/layout/execution-meter.tsx` | The card in the sidebar, with the Pro tag and the Upgrade link |
| `features/executions/components/history/limit-notice.tsx`, `run-alerts.tsx` | The banner on **Executions** and the alert on a skipped run |

Also: the columns on `User` and `AppSettings` in `prisma/schema.prisma`, and `Execution.source` (`"workflow"`, `"campaign"`, or `"limit"` for a skipped run, which never counts).
