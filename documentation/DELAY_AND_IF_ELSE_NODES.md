# Delay and If/Else nodes: how they work

These two nodes are in the **Flow** group of the node picker (press **N** in the editor). **Delay** pauses a run for a set time. **If/Else** checks values from earlier steps and sends the run down one of two branches. Neither node needs credentials, an API key or a paid service: both are plain workflow logic, run by the same Inngest function as every other node.

This guide explains what each node does, every setting, the exact rules they follow during a run, and where the code lives.

## How a run moves through a workflow

Both nodes build on the workflow runner in `inngest/functions.ts` (`executeWorkflow`), so it helps to know how it works.

1. When a trigger fires, the runner loads the nodes that can be reached from that trigger and sorts them so every node comes after the nodes that feed it (a topological sort). This plan, with each node's settings and the connections, is saved in the run's first step.
2. It walks that list in order. A node runs only once **a path reaches it**:
   - after a node succeeds, the nodes on its normal output are reached;
   - after a node fails, the nodes on its red **on error** output are reached (if it has none, the run fails);
   - after a **branching node** (the If/Else) succeeds, only the nodes on the output it picked are reached.
3. A node with several incoming connections runs **once**, in its turn, if at least one of them reached it.
4. A node that is never reached is skipped, and so is everything that can only be reached through it.
5. The run's data (the *context*) is handed from each step that runs to the next. Most steps add their result to it under their variable name, so a step can use the results of any step that ran before it.

Inngest saves the result of every step. When a run resumes, for example after a Delay, Inngest starts the function again from the top, but saved steps return their saved results instead of running again. So a step that already sent an email doesn't send it twice. It also means a decision has to be saved in a step to come out the same each time. The If/Else does this, as described below.

## Delay

### What it does

The Delay node waits for the time you set, then hands the run's data to the next step unchanged. The wait starts when the run reaches the node, after the steps before it have finished.

### Settings

| Setting | What it means |
| --- | --- |
| **Wait for** | A whole number and a unit: seconds, minutes, hours or days. The quick picks fill in 30 seconds, 5 minutes, 1 hour or 1 day. |

- The wait must be at least **1 second** and at most **7 days**.
- A Delay you never open waits **5 minutes**, and the canvas says so ("Waits 5 minutes").
- The node has no **on error** output, so when a Delay stops, the run stops. That happens for a bad setting, with a message such as `Delay: A Delay can wait up to 7 days (168 hours).`, or when the workflow is deleted or its owner banned during the wait (step 5 below).

### What happens during a run

1. The node shows a spinner in the editor (if it is open) for the whole wait.
2. The settings are checked again on the server. A bad setting stops the run and isn't retried, because a retry can't fix it.
3. The node calls Inngest's `step.sleep("delay-<nodeId>", milliseconds)`. The run sleeps: no code runs while it waits, and restarting or redeploying the app doesn't lose the wait.
4. When the time is up, Inngest wakes the run, at the set time or a moment after. The steps before the Delay return their saved results, the sleep counts as done, and the run carries on from the Delay.
5. The Delay checks that the workflow still exists and that its owner isn't banned (a saved step, `delay-<nodeId>-check`). If either changed during the wait, the run stops with a message saying why, and nothing after the Delay runs. Without this check a deleted workflow's run would carry on, because the run uses the plan it saved at the start, and deleting a workflow keeps its run history.
6. The data passes through unchanged. The Delay adds no variables.

In the **execution history**, the step shows as *Running* with the note "Waiting 5 minutes" during the wait, then *Done* with "Waited 5 minutes". Steps after it show "Waiting" until the run reaches them.

### Limits and things to know

- **How long a run can last.** Inngest Cloud ends a run after 30 days in total on the Free plan (90 days on Pro), waits included. One Delay waits at most 7 days, so a run can hold a few long Delays, but they add up: keep the total under your plan's limit. See [Inngest's limits](https://www.inngest.com/docs/durable-execution/limits) and [`step.sleep`](https://www.inngest.com/docs/reference/typescript/v4/functions/step-sleep).
- **A waiting run keeps the workflow it started with.** Editing and saving the workflow during a wait doesn't change runs that are already waiting: they finish with the steps and settings they started with, and the next run uses the new version. Deleting the workflow, or banning its owner, stops waiting runs when their wait ends.
- **Each run waits on its own.** If a schedule starts a new run while an earlier one is still waiting, both carry on separately. A schedule that fires more often than the wait builds up waiting runs.

## If/Else

### What it does

The If/Else node checks one or more conditions against the run's data, then carries on down one of two outputs:

- **True** (top, green): runs when the conditions are met;
- **False** (bottom, grey): runs otherwise.

Lines from these outputs are drawn in the same colours and tagged **True** or **False** on the canvas. The node passes the data on unchanged and adds no variables.

### Settings

| Setting | What it means |
| --- | --- |
| **Conditions** | Up to 10. Each has a value to check, an operator, and (for most operators) a value to compare it with. Both values can be typed text, variables from earlier steps such as `{{jobSearch.total}}`, or a mix. Click a variable above the conditions to insert it where the cursor was. |
| **Go down True when all / any of these are met** | Shown with two or more conditions. **All** means every condition must hold (AND). **Any** means one is enough (OR). |
| **Ignore letter case** | On by default. "Remote" then matches "remote" in the text comparisons. |

A new If/Else has one empty condition and shows "Double-click to set up" on the canvas. It can't run until each condition is filled in. When you save, the dialog also checks a number or date typed into the second field; values that come from variables are only known during a run.

### Operators

| Group | Operator | True when |
| --- | --- | --- |
| Text | is equal to / is not equal to | the two values are (not) the same |
| Text | contains / does not contain | the value includes (doesn't include) the other one |
| Text | starts with / ends with | the value begins (ends) with the other one |
| Number | is greater than / is at least / is less than / is at most | `>`, `>=`, `<`, `<=` |
| Date and time | is after / is before | the value is later (earlier) than the other one |
| Yes or no | is true / is false | the value reads as yes (no); there is nothing to compare with |
| Any value | is empty / is not empty | the value is (isn't) empty; there is nothing to compare with |

### How values are read

- A field that is **exactly one variable**, such as `{{jobSearch.total}}` or `{{googleSheet.row.[First name]}}`, keeps the variable's own value: a number stays a number, and a list stays a list. Paths can use dots, `[bracketed names]` and list positions (`items.0`).
- Any other field, such as `Hi {{name}}` or `{{json article}}`, is filled in with Handlebars, like the other nodes do, and becomes text.
- A variable that doesn't exist reads as empty.

### How values are compared

- **Text.** Spaces at the start and end are ignored, and so is letter case unless you turn that off. Lists and objects are compared as their JSON text, so `{{jobSearch.jobs}}` *contains* `Google` is true when Google appears anywhere in the job list, field names included.
- **is equal to** compares numbers as numbers when both values are plain numbers, so `5` equals `5.0` and `1,200` equals `1200`. Values with a leading zero, like `007`, are compared as text, because they are usually codes that must match exactly.
- **Numbers** can be written `10`, `-2.5`, `.5`, `1,234,567` or `12,34,567`. `12,5` is not read as a number, because in many countries that comma is a decimal point. Exponents, currency signs, units and percent signs aren't read either.
- **Dates and times** can be:
  - `now`, `3 days ago` or `in 2 hours` (units: seconds, minutes, hours, days, weeks), counted from the moment the If/Else runs;
  - a Unix timestamp in seconds (10 digits) or milliseconds (13 digits), as text or as a number;
  - any date JavaScript can read that has a four-digit year, such as `2026-12-31`, `2026-12-31T09:00:00Z` or `Tue, 08 Dec 2026 10:00:00 GMT`.

  A date on its own, like `2026-12-31`, means midnight UTC. A date and time without a time zone, like `2026-12-31 09:00`, is read in the server's time zone, so add `Z` or an offset when it matters.
- **Yes or no.** `true`, `yes`, `y`, `on`, `1` and `checked` count as yes; `false`, `no`, `n`, `off`, `0` and `unchecked` count as no, in any letter case. Google Sheets checkboxes (`TRUE`/`FALSE`) work.
- **Empty** means nothing at all, text that is blank, an empty list or an empty object. `0` and `false` are not empty.

**When a value can't be read the way the operator needs**, such as text where a number or date is needed, or `maybe` for *is true* or *is false*, that condition is **false** and the history says why (`"abc" isn't a number.`). The run doesn't fail: it takes the False branch, or the True branch if another condition is enough under **any**. Only a setting problem fails the run: an empty field, or `{{ }}` syntax Handlebars can't read.

### What happens during a run

1. The node shows a spinner in the editor while it works, then a check mark.
2. The settings are checked on the server. A bad setting stops the run and isn't retried.
3. Every condition is evaluated inside one saved step, `if-else-<nodeId>`. All conditions are checked, even when the first one already decides the result, so the history can show each of them. Saving the answer in a step matters: when Inngest replays the run later (after a Delay, say), it reuses the saved answer, so the run never switches branch, even for a condition like *is after now*.
4. The conditions are combined with **all** (every one is true) or **any** (at least one is true).
5. The node tells the runner which output to follow through `selectOutput("true")` or `selectOutput("false")`, and returns the data unchanged.
6. The runner follows only the connections from that output. Steps on the other branch are skipped, along with every step that can only be reached through them. A step that is also connected from the branch taken, or from anywhere else that ran, still runs, once.

For example, with `If/Else -> (True) A -> C` and `If/Else -> (False) B -> D -> C`, a True result runs A and C and skips B and D. A False result runs B, D and C and skips A.

### In the execution history

- The If/Else step reads "Took the True branch" or "Took the False branch".
- Its **Input** tab shows the result, whether all or any conditions were needed, and each condition with the values it actually compared, whether it passed, and a note when the values couldn't be compared. Long values are cut at 300 characters.
- Its **Output** tab shows `{ "branch": "true" }` or `{ "branch": "false" }`.
- Steps that didn't run explain why: "Skipped: If/Else took the True branch", or "Skipped: the step before it didn't run" further down the same branch. The same notes cover error paths ("Not needed: Groq didn't fail") and runs that stopped early.

### Examples

| Goal | Condition |
| --- | --- |
| Only send emails when the job search found something | `{{jobSearch.total}}` **is greater than** `0` |
| Only save contacts when HR emails were found | `{{hrContacts.emailsFound}}` **is at least** `1` |
| Act on sheet rows marked as applied | `{{googleSheet.row.Status}}` **is equal to** `Applied` |
| Skip rows without an email address | `{{googleSheet.row.Email}}` **is not empty** |
| Only share articles from the last day | `{{article.published}}` **is after** `1 day ago` |
| Follow up only when Gmail accepted the message | `{{emailResult.sent}}` **is true** |
| Reply differently when an AI answer mentions a deadline | `{{aiReply}}` **contains** `deadline` |

`Status` and `Email` stand for your own sheet's column names, and `aiReply` for the variable name you gave a Groq or Gemini node. The variable chips in the dialog list the real names.

## Code map

| File | What it holds |
| --- | --- |
| `features/executions/components/delay/config.ts` | Delay settings, units, limits (1 second to 7 days), default, validation shared by the dialog and the run |
| `features/executions/components/delay/executor.ts` | The run: validates, reports, `step.sleep`, checks the workflow still exists and its owner isn't banned, passes the data on |
| `features/executions/components/delay/node.tsx`, `dialog.tsx` | Canvas node and settings dialog |
| `features/executions/components/if-else/config.ts` | Conditions, operators, output ids (`true`, `false`), number and date parsing, validation, canvas summary |
| `features/executions/components/if-else/evaluate.ts` | The comparison rules above (server only) |
| `features/executions/components/if-else/executor.ts` | The run: validates, evaluates in a saved step, reports, picks the output |
| `features/executions/components/if-else/node.tsx`, `dialog.tsx` | Canvas node with True/False outputs, and the settings dialog |
| `inngest/functions.ts` | The runner: which nodes are reached, `selectOutput`, the branch recorded as the step's output, connections saved in the run's plan |
| `features/executions/types.ts` | `selectOutput` in the executor parameters |
| `features/executions/components/base-execution-node.tsx` | `outputs` (named output handles) and `errorOutput` (hide the red handle) |
| `features/editor/components/branch-edge.tsx`, `editor.tsx` | True/False tags and colours on branch lines |
| `app/(dashboard)/(rest)/executions/[execution_id]/page.tsx` | Step notes: branch taken, time waited, why a step was skipped |
| `components/layout/node-selector.tsx` | The Flow group in the node picker |
| `prisma/migrations/20261208210000_delay_and_if_else_nodes` | Adds `DELAY` and `IF_ELSE` to the `NodeType` enum |

### Adding another node with several outputs

1. Pass `outputs={[{ id, label }]}` to `BaseExecutionNode`. Each `id` is saved as the connection's `fromOutput`, so don't rename an id once workflows use it.
2. In the executor, work out the choice inside a `step.run` so replays repeat it, then call `selectOutput(id)`.
3. Add the ids and their labels to `BRANCH_LABELS` in `app/(dashboard)/(rest)/executions/[execution_id]/page.tsx`, so the history says which output was taken and why the steps on the others were skipped.
4. If the new output ids should get their own line style, add them to the edge mapping in `features/editor/components/editor.tsx`.
