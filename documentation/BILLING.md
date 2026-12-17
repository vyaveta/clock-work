# Pro plan and billing

Clock Work has two plans. **Free** is what every account gets. **Pro** costs **₹500 a month** and does one thing: it raises the number of runs a day from **10 to 30**, for someone who has used up what an admin allows. **Every node, every credential (including AI keys) and every other feature is free for everyone**, and **admins have no limits and pay for nothing**. **Admins can see every payment.**

Payments go through **[Polar](https://polar.sh)**, which takes the card payment, sends the invoice and handles tax. **Clock Work never sees card details.** Polar keeps a fee from every payment (see [polar.sh/pricing](https://polar.sh/pricing)); every amount Clock Work shows is **before that fee**. Nothing else here costs anything to run.

Clock Work keeps its own copy of who is on Pro and of every payment, so running a workflow never waits for Polar.

---

## For people

### The Billing page

**Billing** in the sidebar opens the page for the signed-in person:

- **Your plan**: Free or Pro, what it says about renewing, and the runs a day and a month they get now.
- **Free and Pro** side by side, with the real price from Polar and the real limits an admin has set. **Upgrade to Pro** opens Polar's checkout.
- **Payments**: every payment for Pro, with its date, invoice number, amount, refund and status.
- **Manage billing** (for an account whose subscription is running, including one whose renewal failed) opens Polar's own page: change the card, download invoices, **cancel** or resume. Such an account is never offered a second checkout, so nobody pays twice.

After paying, Polar sends the person back to **Billing**. The page asks Polar until Pro shows up (usually a few seconds) and then says **You are on Pro**. If Polar is slow, a note says so, with a **Check again** button. The plan also updates by itself as soon as Polar sends its message.

| What the page says | What it means |
| --- | --- |
| **Free** | Never paid. |
| **Pro**, "Renews on …" | Paying, and it renews by itself. |
| **Pro trial** | On a trial that renews when it ends. |
| **Pro, ending**, "Pro until …. It won't renew." | Cancelled. Pro stays until the end of the period that was paid for. |
| **Payment failed** | The renewal didn't go through. **Update payment method** opens Polar. Pro is off until it works. |
| **Free**, "Pro ended on …" | Pro ran out. **Subscribe again** starts a new one. |

### Where Pro shows up

Pro is only offered where runs run out. Nothing else asks for money.

- The sidebar's **Executions** card shows a **Pro** tag on Pro accounts, and an **Upgrade** link on a free account once **80% of today's runs** are used (and while the limit is reached), if Pro would give it more runs a day. Before that the card only counts. **Billing** is always in the sidebar for anyone who wants to look.
- The amber **Execution limit reached** banner on **Executions** (when a day's runs ran out), and the message when the **Execute** button is refused, offer **See Pro** when Pro would give the account more runs a day.
- Saving a credential never needs Pro: the AI keys (OpenAI, Gemini, Anthropic, Groq, OpenRouter, Cloudflare, NVIDIA), Google sign-in, the Meta and LinkedIn apps, the chat apps (Discord, Slack, Telegram, WhatsApp) and Apify are all free to save.

### What decides how many runs an account gets

Strongest first:

1. **Admins** have no limit.
2. **Limits an admin set for that one account** always win, Pro or not. The Billing page says so, so nobody pays for a number that cannot change.
3. **Pro accounts** follow the Pro numbers: **30 a day**, no monthly limit, until an admin changes them. **Pro is never worse than Free:** if an admin gives Free more than Pro, a Pro account gets the larger.
4. **Everyone else** follows the free numbers: **10 a day**, no monthly limit.

See [Execution limits](./EXECUTION_LIMITS.md) for how runs are counted.

---

## For admins

### Payments

**Admin panel**, then **Payments**. Only admins see it.

- **At the top**: what customers paid in total, this month (UTC), what was refunded (one line for each currency), and how many accounts are on Pro, how many of those won't renew, and how many have a failed payment. Amounts include tax and are before Polar's fees; **what you keep is in your Polar dashboard.**
- **The list**, newest first, 25 to a page: the customer and the account it belongs to (or **No account matched**), the date, the amount (with tax, discount and refund), the status, the billing reason (first payment, renewal…), the invoice number, and Polar's order and subscription IDs, which copy with one click. Customers who paid with another email than their account's are marked **Paid as …**.
- **Filters**: **All**, **Paid**, **Refunded** (also partly refunded) and **Other** (pending, void, draft), each with its count.
- **Search** by name, email, invoice number, product or any Polar ID.
- **Refresh from Polar** reads every order and every Pro subscription from Polar again. Use it after setting up the webhook, to bring in older payments, or if a message from Polar was missed. It only reads: nothing is changed in Polar.

The **Accounts** tab marks each account's plan (**Pro**, **Pro, ending**, **Payment failed**, **Was Pro**), and an account's **Execution limits…** dialog says **Same as Pro accounts (30)** for a Pro account.

### Pro limits

In **Accounts**, the **Execution limits** card has two groups of fields: **Free accounts** and **Pro accounts**, each with **Per day** and **Per month** (a number from 0 to 1,000,000, or **No limit**). Where Pro is typed lower than Free, the card says Pro will get the Free number.

---

## Setting up (once)

1. **Run `npx prisma migrate deploy`** on every database. Migration `20261217231500_pro_plan_and_payments` adds the Pro numbers to the app settings, the plan fields to the user table, and the `payment` table. It touches no rows. From then on every account is **Free** until it pays.
2. **In Polar**, make a product named **Clock Work Pro**: recurring, monthly, one fixed price of **₹500 in INR**. Put its ID in `PRO_PRODUCT_ID` and its slug in `PRO_SLUG` in `features/billing/plan.ts`. The price on screen is read from this product, so changing it in Polar changes the page.
3. **The access token** (`POLAR_ACCESS_TOKEN`, already used for checkout) also needs these read permissions: `customers:read`, `subscriptions:read`, `orders:read` and `products:read`. Without them, **Check with Polar** on the Billing page and **Refresh from Polar** in the admin panel say so, and name the permissions to add.
4. **The webhook**: in Polar, **Settings**, **Webhooks**, **Add endpoint**:
   - **URL**: `https://your-domain/api/webhooks/polar`
   - **Format**: Raw.
   - **Events**: `order.created`, `order.paid`, `order.updated`, `order.refunded`, `refund.created`, `refund.updated` and every `subscription.*` event.
   - Copy the **secret** Polar shows and set it as **`POLAR_WEBHOOK_SECRET`**. Without it the route refuses everything.
5. **Sandbox and production.** Outside production, Clock Work talks to Polar's **sandbox** (`NODE_ENV`), where payments are pretend: the sandbox takes the test card `4242 4242 4242 4242` with any future date and any code. In production it uses the real Polar, which has **its own organisation, product, token and webhook**: repeat steps 2 to 4 there and update `PRO_PRODUCT_ID`.
6. `POLAR_SUCCESS_URL` is no longer used: Polar sends people back to `/billing`.

Until the webhook exists, Pro still works: the page and the sidebar ask Polar themselves. The webhook makes it instant, and is what fills **Payments** without pressing **Refresh**.

---

## How it works

- **A copy in the database.** `User.proUntil` (when Pro ends), `proStatus`, `proRenews`, `proSubscriptionId` and `planSyncedAt` say where an account stands, and a `Payment` row holds each order (keyed by Polar's order ID, so a message that arrives twice or late changes nothing). Running a workflow only reads this copy. **The run path never calls Polar**, and a test keeps it that way.
- **How the copy stays right.** Polar is asked: when its webhook calls; when someone opens **Billing** or presses **Check with Polar**; when an admin presses **Refresh**; and when the sidebar finds a plan that **ran out recently** (every 10 minutes for 3 days, then every 6 hours) in case the renewal message was missed. A message from Polar is never trusted for the plan itself: it only says "look again", and the plan is read from Polar's subscriptions.
- **When Polar is down.** The last known plan stays, a failure isn't retried for a minute, and Billing says it couldn't reach Polar. Nothing else depends on it: runs only read the copy.
- **Which account a payment belongs to.** The customer's external ID is the account's ID (checkout sets it). A customer made some other way is matched by email, and a payment that matches nobody is kept anyway, shown as **No account matched**, and attached the next time it is read again (for example by **Refresh from Polar**) if the account has appeared.
- **The webhook is signed.** Nobody is signed in when Polar calls, so the signature (Standard Webhooks, with `POLAR_WEBHOOK_SECRET`) is the only credential. A message with a wrong or missing signature is refused with 403 before anything is read; a body over 1 MB with 413; a kind of message it doesn't know with 202 (nothing to do); and a failure on Clock Work's side with 500, so Polar sends it again.

### Not done

- There is no **yearly** plan and no coupon screen. Polar has both: add a price or a discount there.
- An admin **cannot grant Pro** to an account without a payment. Give the account its own limits in its **Execution limits…** dialog instead.
- Nothing is locked behind Pro any more (saving AI keys used to be). If something should be, a gate must be added by hand: there is no ready-made "Pro only" check in the code.
- Plans are checked by asking when something looks off, not by a daily job.

---

## Code map

| File | What it holds |
| --- | --- |
| `features/billing/plan.ts` | The product and price, money formatting, who counts as Pro, how a plan reads (free, active, trial, ending, failed, ended) and when to ask Polar again. Plain functions the server and the screens share |
| `features/billing/payments.ts` | An order from Polar as a row, how a status reads, and the totals per currency |
| `features/billing/copy.ts` | The plan's words (tags, one-line details, "30 runs a day") |
| `lib/billing.ts` | The Polar and database side: reading a plan, `healPlan`, matching customers to accounts, keeping orders, `handlePolarEvent`, the price, `getBillingStatus` and the admin's lists and totals |
| `app/api/webhooks/polar/route.ts` | The webhook |
| `features/billing/server/routers.ts` | `billing.status` and `billing.sync` for the signed-in person |
| `features/billing/components/`, `hooks/` | The Billing page and its buttons |
| `app/(dashboard)/(rest)/billing/page.tsx` | The page, and the checkout it comes back to |
| `features/admin/server/routers.ts` | `paymentSummary`, `payments`, `refreshPayments`, and the Pro numbers in `setExecutionDefaults` |
| `features/admin/components/payments-panel.tsx`, `hooks/use-payments.ts`, `app/(dashboard)/(rest)/admin/payments/page.tsx` | The Payments tab |
| `features/executions/limits.ts`, `lib/execution-limits.ts` | Which numbers an account follows (`limitsFor`, `proLimits`) and where they are saved |
| `components/layout/execution-meter.tsx` | The sidebar card, with the Upgrade link |
| `lib/auth.ts`, `lib/auth-client.ts`, `lib/polar.ts` | Checkout and the customer portal (Better Auth's Polar plugin) and the Polar client |

Also: `User` (`proUntil`, `proStatus`, `proRenews`, `proSubscriptionId`, `planSyncedAt`), `Payment` and `AppSettings` (`proDailyExecutions`, `proMonthlyExecutions`) in `prisma/schema.prisma`.
