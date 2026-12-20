# For each item and Webhook trigger: how they work

**For each item** repeats a few steps for every item in a list, for example every row of a Google Sheet. **Webhook trigger** gives a workflow a URL and starts it every time something calls that URL. Together they cover jobs like "email everyone on this list" or "run this whenever my form sends a request".

For each item is in the **Flow** group of the node picker (press **N** in the editor). Webhook is in **Triggers**. Neither needs credentials, an API key or a paid service: both are plain workflow logic, run by the same Inngest function as every other node.

This guide explains what each node does, every setting, the exact rules they follow during a run, their limits, and where the code lives. How a run moves through a workflow (which nodes are reached, "on error" outputs, branches) is explained in `DELAY_AND_IF_ELSE_NODES.md`; the loop follows the same rules for the steps inside it.

## Example: email everyone in a sheet

```
Manual trigger → Google Sheets (read) → For each item ─ Each item ──→ Gmail
                                                      └ Once complete → Gmail (to yourself)
```

1. **Google Sheets**: read the rows and name the variable `sheet`. The rows come out as `{{sheet.rows}}`, each one an object keyed by your column names.
2. **For each item**: set **List to go through** to `{{sheet.rows}}` and **Call each item** to `person`.
3. Connect **Each item** to a **Gmail** node. In it, `{{person.Email}}` is the address in the sheet's `Email` column, and `{{person.Name}}` is the `Name` column (use your own column names).
4. Connect **Once complete** to what should happen after the last email, for example a Gmail step to yourself saying `{{loop.succeeded}} of {{loop.total}} emails were sent`.
5. Before the real run, set **Only go through the first** to 3 and look at the run history.

## For each item

### What it does

The node goes through a list, one item at a time and in order. It has three outputs:

| Output | Colour | What runs from it |
| --- | --- | --- |
| **Each item** | violet | The steps connected here run once for every item. |
| **Once complete** | green | The steps connected here run once, after the last item. |
| **On error** | red | Runs when the loop stops: an item failed and you chose **Stop the loop**, or the list can't be read. Like on every node, without it the run fails. |

Lines from the first two outputs are drawn in their colour and tagged **Each item** or **Once complete** on the canvas. In the editor the node shows a spinner until the last item is done.

### Settings

| Setting | What it means |
| --- | --- |
| **List to go through** | A variable that holds a list, such as `{{sheet.rows}}`, or items you type. Click a variable above the field to insert it where the cursor was. The dialog shows how many items your typed list has. |
| **Call each item** | The variable that holds the current item inside the loop. Default `item`. Letters, numbers and underscores, starting with a letter. `loop` and `lastError` are taken. |
| **If an item fails** | **Stop the loop** (recommended): the first failure stops the loop and the run, and nothing more is sent. Items already done stay done. **Skip it and carry on**: the item is noted as failed and the loop moves on. |
| **Only go through the first** | Optional. Handy for trying a workflow on a few items before running it on the whole list. Empty means all of them. |

A For each node you never opened shows "Double-click to set up", and the run stops at it with a message saying what is missing.

### How the list is read

- A field that is **exactly one variable**, like `{{sheet.rows}}`, uses the variable's own value, so a list of rows stays a list of rows.
- Any other field, such as typed items or `{{a}}, {{b}}`, is filled in as text first.
- **A list** is used as it is. **Text** that is a JSON list (`["a@x.com", "b@y.com"]`) becomes that list. Any other text is split at line breaks, commas and semicolons, so one address per line and `a@x.com, b@y.com` both work. Spaces and blank items are dropped.
- **A number or yes/no** is a list of one item. **Nothing, an empty text, or an empty list** is a list with no items: the loop finishes straight away and **Once complete** runs.
- A variable that **doesn't exist** is an error (`"{{sheet.rowz}}" has no value in this run`), not an empty list, because it is nearly always a typo.
- A **single record** (an object, not a list) is an error: `"{{x}}" is a single record, not a list`.
- The list can hold **up to 1,000 items**; more is refused before anything runs. Other limits may bite first, see below.

### Variables

Inside the loop (on the steps connected to **Each item**):

| Variable | What it holds |
| --- | --- |
| `{{item}}` (or the name you chose) | The current item. For a row, add the column name: `{{item.Email}}`. |
| `{{loop.number}}` | Which item this is, from 1. `{{loop.index}}` counts from 0. |
| `{{loop.total}}` | How many items the loop goes through. |
| `{{loop.first}}`, `{{loop.last}}` | True for the first / last item. |

Each item starts from the data the loop received, plus the item and `loop`. What a step adds while handling one item (say `{{emailResult.sent}}`) is there for that item's later steps only, not for the next item and not after the loop. Everything else from before the loop is available in every item.

After the loop (on the steps connected to **Once complete**), `loop` describes how it went:

| Variable | What it holds |
| --- | --- |
| `{{loop.total}}` | How many items the loop went through. |
| `{{loop.succeeded}}`, `{{loop.failed}}` | How many items worked, and how many failed and were skipped. |
| `{{json loop.errors}}` | The failures, each with `number`, `step` and `message`. |
| `{{json loop.results}}` | What each successful item's steps added, in order. |

When a loop sits inside another loop's item, `loop` there describes the inner loop once it has finished, so the outer loop's `{{loop.number}}` is no longer available to the steps after the inner loop in that item.

### What happens during a run

1. The settings and the list are checked on the server. A bad setting or an unreadable list stops the run and isn't retried, because a retry can't fix it. So does a loop with nothing on **Each item**, or with the same step on both **Each item** and **Once complete**.
2. The list is cut to **Only go through the first** items, then checked against the limits below.
3. The items run one after another. For each one, the steps connected to **Each item** run by the same rules as anywhere else: a step runs once a path reaches it, an If/Else picks a branch, a failing step with an **on error** path follows it. Every item makes its own decisions, so item 2 can take the False branch of an If/Else while item 1 took True.
4. A failed step is retried once, then the item counts as failed. With **Stop the loop**, the loop stops and the run fails with a message such as `Item 2 of 3 failed at Gmail send: ...`. With **Skip it and carry on**, the failure is noted and the next item starts.
5. What the steps of an item did is written to the run history in one go, when the item is done.
6. After the last item the node hands the data on with the `loop` summary, and only **Once complete** is followed. **Each item** isn't followed again on the main path.

If the loop stops, its **On error** output runs (when connected), and `{{lastError.message}}` holds the reason.

### Limits

- **Items run one at a time**, not in parallel, so the order is kept and a slow step slows every later item. A Delay inside the loop waits for every item.
- **A run can use about 1,000 steps** (Inngest's limit), and the loop's steps count towards it. Most nodes use one step, the loop records each item in one more, a few nodes use more (Gmail two, Delay two, creating a calendar event two), and Modify uses none. Roughly, **900 ÷ (steps per item)** items fit:

  | Steps the nodes inside the loop use for one item | Items that fit |
  | --- | --- |
  | 1, for example one HTTP Request | about 450 |
  | 2, for example one Gmail step, or two HTTP Requests | about 300 |
  | 3 | about 225 |
  | 4 | about 180 |

  A list that can't fit is refused with a message such as `185 items would need about 1,022 steps ... Nothing was run.` The loop first counts the steps that run for every item, meaning the ones before any If/Else or "on error" path. If even those don't fit, nothing runs. Otherwise it measures the first item and, if the rest won't fit, stops right after it. That item has already run, so a rerun would repeat it. Use **Only go through the first** to try a list, and split a long list into several runs.
- **Live status on the canvas** is shown for the first item only. The nodes inside the loop then stay quiet to save steps; the run history shows every item.
- **A run lasts at most as long as Inngest allows** (30 days on the Free plan). A Delay inside a loop adds up over the items.
- **Gmail has its own sending limits** per day. A loop doesn't change them: a failure from Gmail fails that item.
- Loops can be **nested**. Each inner loop counts its own items, and the step budget is shared.

### On the canvas while it runs

A running step of any kind has a **ring** that sweeps round its whole outline, however tall or short the card is. A running For each step also shows how far it has got: the line under its name reads **Item 12 of 87** (**Item 12 of 87, 2 failed so far** once an item has failed, **Starting…** until the run has read the list), and a thin **progress bar** along the bottom edge fills as items finish. The bar goes away the moment the step ends. The numbers come from the run the editor's console already follows, so they cost no extra request however many loops the canvas has; a read-only preview, which has no run to follow, shows the ring only. Code: `components/react-flow/node-status-indicator.tsx` (the ring), `features/executions/hooks/use-loop-progress.ts` and `features/executions/components/for-each/config.ts` (`describeLoopProgress`, `loopFraction`).

### In the execution history

- The loop's step reads **"3 of 3 items finished"**, **"2 of 3 items finished, 1 failed and was skipped"** or **"Stopped at item 2 of 3"**. While it runs it reads "Item 4 of 12".
- Under it, a list of **items**, with a filter for **All** and **Failed**. Each item reads what it did ("Sent an email to ada@example.com", "If/Else: took the False branch"), its time, and a red line with the reason when it failed. Open an item to see its steps with their input, output and settings. Long input and output are cut at 6,000 characters per step, but emails are kept whole.
- A run whose items failed and were skipped is marked as successful, with a **Some items failed** notice on the run page and in the editor's run history.
- Emails sent in a loop count towards the run's email total and appear in the email search like any other.
- On the run page, emails and posts made inside a loop say which item they came from.

### Examples

| Goal | List to go through |
| --- | --- |
| Every row of a sheet | `{{sheet.rows}}` |
| Addresses typed in | one per line, or `ada@example.com, grace@example.com` |
| A list a webhook sent | `{{webhook.body.emails}}` |
| The articles an RSS node read | the RSS Read node's list of articles |
| Try three rows first | `{{sheet.rows}}` with **Only go through the first** set to 3 |

## Webhook trigger

### What it does

The Webhook trigger gives the workflow a URL. **Every call to the URL starts one run**, with what the call sent available to the steps. The caller gets an answer straight away (`202`, `{"success": true, "message": "Workflow started."}`); the workflow runs in the background, so the caller never sees its result.

GET, POST, PUT, PATCH and DELETE all work. There is nothing to set up: add the node, save the workflow, open the node and copy the URL.

### The URL

```
<your app's address>/api/webhooks/incoming/<trigger id>/<signature>
```

- It appears in the node's settings once the workflow is **saved**. Until then the dialog says "This trigger has no URL yet", and it checks again after each save.
- The address comes from `NEXT_PUBLIC_APP_URL`, or `http://localhost:3000` when that isn't set. A localhost address only works on this computer, and the dialog warns about it. For other services to reach it, start a public tunnel, set `NEXT_PUBLIC_APP_URL` to its address and restart the app.
- The **signature** is a keyed hash (HMAC-SHA256) of the trigger's id, made with the server's `GOOGLE_FORMS_WEBHOOK_SECRET`. Nothing secret is stored in the node. The hash input has its own prefix, so it can't be mistaken for the Google Form trigger's workflow signature, which uses the same server secret.
- The workflow's **saved** version runs. Edit and save before testing a change.

### What the workflow receives

The call is available as `webhook`:

| Variable | What it holds |
| --- | --- |
| `{{webhook.body}}` | What was sent. JSON arrives as fields you can use, like `{{webhook.body.email}}`, and a JSON list arrives as a list. `null` when nothing was sent. |
| `{{webhook.query}}` | Parameters in the URL: `?email=a@b.com` gives `{{webhook.query.email}}`. A parameter given twice becomes a list. |
| `{{webhook.method}}` | `GET`, `POST`, `PUT`, `PATCH` or `DELETE`. |
| `{{webhook.headers}}` | The headers the caller sent, with lower-case names. `cookie`, `authorization` and `proxy-authorization` are removed. |
| `{{webhook.receivedAt}}` | When the call arrived, as a date and time. |

The run history shows "Webhook call (POST)" as the trigger, and the run page lists what the call sent. Like everywhere in the history, values whose names look secret (`token`, `password`, `api_key` and the like) are hidden there; the run itself still gets them.

### How a call is read

- **JSON** (`Content-Type: application/json`, or anything ending in `+json`) is parsed. Invalid JSON is answered with `400`.
- **A body that reads as JSON without saying so** is parsed too, because tools like `curl -d` send JSON as a form.
- **A URL-encoded form** (`application/x-www-form-urlencoded`, what an HTML form sends) becomes an object. A field given twice becomes a list.
- **Plain text** stays text.
- **Multipart forms** (file uploads) aren't supported and get `415`.

### Answers

| Status | When |
| --- | --- |
| `202` | The workflow was started. |
| `400` | The body says it is JSON but isn't. |
| `401` | The signature in the URL is wrong. Nothing else is checked or run. |
| `404` | The trigger was deleted, or the workflow was saved without it. |
| `413` | The body is larger than 200 KB. |
| `415` | The body is a multipart form. |
| `429` | More than 60 calls in a minute to this URL. `Retry-After` says how many seconds to wait. |
| `500` | The workflow couldn't be started. Try again. |

Calls from a web page work too: the URL answers browsers' preflight (`OPTIONS`) requests and allows any origin, because the URL itself is the credential.

### Limits and keeping it private

- **Body size**: up to about **200 KB**. A run starts from an Inngest event, which can carry 256 KB, and the body gets most of it.
- **Rate**: **60 calls a minute** per URL, so a sender stuck in a loop can't start thousands of runs (each run can send emails). The count is kept in the server's memory, so with several server instances each has its own count: it stops floods, it isn't an exact quota.
- **The URL is the only thing protecting the trigger.** Anyone who has it can start the workflow, so treat it like a password. The dialog says so.
- **Only the workflow's owner can see the URL.** The server signs a URL only for a saved trigger in one of the signed-in user's own workflows.
- **A copy of the workflow, a fork from Explore or a duplicated trigger gets new URLs**, because the signature depends on the trigger's id. The old URL keeps working only for the original.
- **There is no "regenerate" button.** To get a new URL, add a new Webhook trigger, connect it in place of the old one, and delete the old one: its URL stops working at once (`404`).
- If `GOOGLE_FORMS_WEBHOOK_SECRET` is ever changed, every webhook URL changes with it (the Google Form triggers' too).
- A banned owner's workflows don't run: the call is still answered with `202`, but the run stops at once.

### Try it

The trigger's settings show these with your URL filled in. Replace `<url>` with it:

```powershell
Invoke-RestMethod -Method Post -Uri "<url>" `
  -ContentType "application/json" `
  -Body '{"emails": ["ada@example.com", "grace@example.com"]}'
```

```bash
curl -X POST "<url>" -H "Content-Type: application/json" -d '{"emails": ["ada@example.com", "grace@example.com"]}'
```

Then connect a **For each item** node with `{{webhook.body.emails}}` and email each address.

## Code map

| File | What it holds |
| --- | --- |
| `features/executions/components/for-each/config.ts` | Settings, output ids (`each`, `done`), list typing, validation shared by the dialog and the run, canvas summary |
| `features/executions/components/for-each/list.ts` | Turns the list setting into items (server only) |
| `features/executions/components/for-each/executor.ts` | The run: validates, reads the list, hands the items to the runner, sets the `loop` summary, picks **Once complete** |
| `features/executions/components/for-each/node.tsx`, `dialog.tsx` | Canvas node with its three outputs, and the settings dialog |
| `inngest/functions.ts` | The runner: runs a loop's steps once per item (`runLoop`, `walk`), the step budget, one history write per item |
| `inngest/loops.ts` | Which steps belong to which loop (the steps behind **Each item**, minus those behind **Once complete**; inner loops own their steps) |
| `inngest/step-scope.ts` | Gives each item's steps their own ids (`<loop id>:<n>:<step id>`), counts steps, keeps the nodes quiet after the first item |
| `features/executions/server/history.ts` | `recordItem` (one write per item), `noteLoopStart`, history rows keyed by `scope` |
| `features/executions/lib/timeline.ts`, `components/history/step-timeline.tsx`, `run-alerts.tsx` | The loop's note, its items list and the skipped-items notice |
| `app/(dashboard)/(rest)/executions/[execution_id]/page.tsx`, `features/editor/components/run-history.tsx` | Run page and editor run history |
| `features/triggers/webhook-trigger/config.ts` | The `webhook` variable, its fields, the limits |
| `features/triggers/webhook-trigger/request.ts` | Reads a call (JSON, forms, text), the size caps and the rate limit (server only) |
| `features/triggers/webhook-trigger/actions.ts` | `getWebhookUrl` and the realtime token, both only for the node's owner |
| `features/triggers/webhook-trigger/executor.ts`, `node.tsx`, `dialog.tsx` | The trigger's run, canvas node, and the dialog with the URL |
| `app/api/webhooks/incoming/[nodeId]/[signature]/route.ts` | The URL itself: checks the signature, the rate, the node, then sends the `workflow/execute` event |
| `lib/webhooks/signature.ts` | `signNodeId`, `verifyNodeSignature` |
| `inngest/channels/webhook-trigger.ts` | The trigger's live status channel |
| `features/editor/components/branch-edge.tsx`, `features/editor/lib/edge-types.ts` | Colours and tags for **Each item** and **Once complete** lines |
| `prisma/migrations/20261209120000_for_each_and_webhook_trigger` | Adds `FOR_EACH` and `WEBHOOK_TRIGGER` to `NodeType`, and `ExecutionStep.scope` (a step inside a loop is stored once per item, e.g. `<loop id>:2`, nested `<loop id>:2/<inner id>:1`). Run `npx prisma migrate deploy` on any other database. |

### Writing a node that works inside a loop

Nothing special is needed. The runner hands every node a `step` that adds the loop item's prefix to step ids, so keep these habits:

1. Put the node's id in every step id (`gmail-send-${nodeId}`), as the existing nodes do. Two nodes with the same step id in one run would share a saved result.
2. Use the `step` you are given, never Inngest's own, and publish live status with `step.realtime.publish`, so it can go quiet after the first item.
3. Keep state in the run's data, not in variables outside the executor: every item runs the same code again.
4. Count your steps. A node that uses many steps lowers how many items a loop can hold. A node that needs none, because its result depends only on the data it receives (Modify, see `MODIFY_NODE.md`), costs nothing per item. The loop's up-front estimate (`leastPerItem` in `runLoop`) assumes every node uses at least one step, so such a node has to be left out of that count, as `NodeType.MODIFY` is.
