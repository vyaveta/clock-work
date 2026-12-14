# Approval node

The **Approval** node stops a run until a person approves or rejects it, then goes on down the matching output. They answer on the **Approvals** page, or from a link sent by email. It is in the **Flow** group of the node picker.

It costs nothing: the wait is held by Inngest, and the email goes out through your own Gmail.

## Example: check an AI draft before it is sent

1. An AI step (Gemini, Groq and so on) writes an email and saves it as `draft`.
2. **Approval**: ask "Send this email?", set **Text to review** to `{{draft}}`, turn on **Let them edit the text before approving** and **Email a link to decide from**.
3. On the **Approved** output, a **Gmail** step with `{{approval.text}}` as its body. That is the draft as approved, with any edits.
4. Leave **Rejected** empty, or connect what should happen instead.

## Settings

| Setting | What it does |
| --- | --- |
| **What needs approving?** | The question, on one line. Takes variables. A filled-in question longer than 200 characters is cut. |
| **Text to review** (optional) | Shown in full to whoever decides. Up to 20,000 characters; longer text fails the step. |
| **Let them edit the text before approving** | Shown when there is text to review. Later steps get the edited text as `{{approval.text}}`. |
| **More details** (optional) | Extra lines under the question, such as who an email is for. Cut after 4,000 characters. |
| **Email a link to decide from** | Off: the request only waits on the Approvals page. On: it is also emailed, so Google must be connected. |
| **Send it to** | **Me** (your account's address) or **Someone else** (one typed address, no variables). |
| **Wait up to** | 1 hour, 1 day, 3 days (the default) or 7 days. No answer in time counts as not approved. |
| **Save the result as** | The variable later steps read, `approval` by default. |

## What happens during a run

1. The request is saved and appears on the Approvals page. The sidebar shows how many are waiting.
2. If email is on, the link is sent.
3. The run waits. The history shows the step as running, with a link to the Approvals page.
4. The first answer wins. The run goes on down **Approved** or **Rejected**. With no answer in time it goes down **Rejected**, and `{{approval.decision}}` is `expired`.

The approver can add a comment, and can edit the text if the step allows it. Changes you make to the workflow while a run is waiting don't affect that run. If the run ends some other way, its open request is withdrawn.

## Results

| Variable | Value |
| --- | --- |
| `{{approval.approved}}` | `true` or `false` |
| `{{approval.decision}}` | `approved`, `rejected` or `expired` |
| `{{approval.text}}` | The text to review. If approved after editing, the edited text. |
| `{{approval.comment}}` | What the person wrote, or nothing |
| `{{approval.decidedAt}}` | When it was answered |

## The emailed link

- **Anyone who has the link can answer**, without an account. Don't forward it. The database keeps only a hash of it, and the run history shows `[private approval link]` in its place.
- The link starts with `NEXT_PUBLIC_APP_URL`, or `http://localhost:3000` when that isn't set. A localhost link only opens on your computer, and the dialog warns about it. With a tunnel such as ngrok, the tunnel has to be running when the person clicks.
- The email shows the first 1,500 characters of the text; the page shows all of it.
- Mail to **someone else** follows the same [sending rules](../README.md#job-emails-protection-against-spam-reports) as the Gmail node, including the Never email list.
- If the email cannot be sent (Google not connected, a refused address), the request is withdrawn and the step fails straight away. It takes the red **On error** output if that is connected.

## Inside For each

Every item asks on its own, **one after another**: the second request appears once the first is answered. Twenty items can mean twenty answers. To approve a whole list once, put the Approval step before the loop.

Each item's result is part of `{{loop.results}}` after the loop.

## Waiting, restarts and limits

- Nothing runs while a request waits, and restarting or redeploying the app keeps the wait.
- **The local Inngest server does not keep waits.** `npm run inngest:dev` (also part of `npm run dev:all`) forgets its runs when it stops, so keep it running while requests are waiting. A request left open from a forgotten run can still be answered until it expires, but nothing happens. Its `--persist` option did not bring a waiting run back when the server was stopped abruptly on Windows. Inngest Cloud, as used by a deployed app, is not affected.
- On Inngest's free plan a whole run, all its waits included, ends after [30 days](https://www.inngest.com/docs/usage-limits/inngest).
- A workflow that is deleted, or whose owner is banned, while waiting stops at the Approval step. Nothing after it runs, not even the On error path.

## Code map

| File | What it holds |
| --- | --- |
| `features/executions/components/approval/` | Settings and limits (`config.ts`), running the step (`executor.ts`), the email (`email.ts`), the editor (`dialog.tsx`, `node.tsx`) |
| `features/approvals/server/` | Listing and answering requests (`approvals.ts`), the link token (`token.ts`), the tRPC router (`routers.ts`) |
| `features/approvals/components/`, `features/approvals/actions.ts` | The Approvals page's cards and the emailed link's page, and its server action |
| `app/(dashboard)/(rest)/approvals/`, `app/approve/[token]/` | The two pages |
| `features/executions/lib/run-stopped.ts` | The error that ends a run without following any other path |

Also: the `approval` table and the node type `APPROVAL` (migration `20261214160000_approval_node`; run `npx prisma migrate deploy` on every database), and the usual node registrations (`executor-registry.ts`, `node-components.ts`, `node-selector.tsx`, `node-labels.ts`, the history files, `lib/workflow-variables.ts`).

The wait is `step.waitForEvent` on the event `approval/decided`, planned together with the step that saves and emails the request, so an instant answer is not missed. The answer itself is read from the database; the event only wakes the run.
