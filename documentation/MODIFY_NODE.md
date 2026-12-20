# Modify node: how it works

**Modify** adds variables to a workflow's data, or changes the ones it already has. Use it to build a subject line once and reuse it, tidy an email address, work out a total, build a list, or drop a field before the next step sees it.

It is in the **Flow** group of the node picker (press **N** in the editor; searching for "set", "edit" or "variable" finds it). It needs no credentials, API key or paid service: it is plain workflow logic, run by the same Inngest function as every other node.

This guide explains what it does, every setting and action, the rules it follows during a run, its limits, and where the code lives. How a run moves through a workflow (which nodes are reached, "on error" outputs, branches) is explained in `DELAY_AND_IF_ELSE_NODES.md`; how the steps inside a loop run is in `LOOP_AND_WEBHOOK_NODES.md`.

## Example: tidy a row and write the subject once

```
Manual trigger → Google Sheets (read) → For each item ─ Each item ──→ Modify → Gmail
```

The loop calls each row `person`. Put a **Modify** node after **Each item** with three changes:

| # | Variable | Action | Value |
| --- | --- | --- | --- |
| 1 | `person.Email` | Trim spaces | |
| 2 | `person.Email` | Make lower case | |
| 3 | `subject` | Set to | `Hello {{person.Name}}` |

Changes 1 and 2 change a variable that already exists (the row's `Email` column); change 3 adds a new one. In the **Gmail** node, use `{{person.Email}}` as the recipient and `{{subject}}` as the subject. Every item starts fresh, so the changes last for that item only.

## What it does

The node makes its changes one after another, from the top down, then hands the new data to the steps after it. Each change names a variable, says what to do with it, and gives a value when the action needs one.

It has the usual input and output, and a red **On error** output. A change can fail because of the data (text where a number is needed), so the output is there for a fallback path, as on every node. Without it, a failing Modify fails the run, or in a loop that item.

On the canvas the node reads `Set subject (+2 more)`, or "Double-click to set up" until its settings are complete.

## Settings

The dialog holds up to 25 changes. Each one has:

| Part | What it means |
| --- | --- |
| **Variable** | The variable to add or change: a name like `subject`, or a path like `candidate.email`. The dialog tags it **Existing variable** (found in a step before this one, or set by a change above) or **New variable**, and shows how to use it later, for example `{{subject}}`. An action that needs something to change (see below) on a name the dialog can't find is tagged **Not found before this step**: it fails when the workflow runs unless the variable exists by then. Click a variable above the fields to insert it: a bare name goes into the name field, `{{name}}` into a value field. |
| **Action** | What to do with it, see the table below. |
| **Value** | What the action needs: a value, the text to add, a number, or the text to find (with **Replace with** next to it). It can hold `{{variables}}`. |
| **Read the value as** | For **Set to** and **Add an item** only: Auto, Text, Number, Yes / No, or List or object. See "How values are read". |

Use the arrows to move a change up or down, and the delete button to remove it (one change always stays). Names the changes above set are offered as variables to click. Saving checks every change and shows what is wrong under the field.

### Actions

| Group | Action | What it does | Needs |
| --- | --- | --- | --- |
| Set | **Set to** | Adds the variable, or replaces its value. | A value, and how to read it. |
| Text | **Add to the end**, **Add to the start** | Joins text to the variable. A variable that doesn't exist yet starts as empty text. | The text. Spaces count. |
| | **Find and replace** | Replaces every match of the text you give with other text. It matches exactly: no patterns, and capital letters matter. | The text to find, and what to put instead (empty removes the matches). |
| | **Make upper case**, **Make lower case**, **Trim spaces** | Changes the text. A number or yes/no is turned into text first. | Nothing. |
| Number | **Add**, **Subtract** | Works with numbers, and with text that is a number such as `"8"`. A variable that doesn't exist yet, or is blank, starts at 0. | A number. |
| | **Multiply by**, **Divide by** | The same, but there has to be a number to start from. | A number. |
| List | **Add an item** | Adds to the end of a list. A variable that doesn't exist yet becomes a new list. | A value, and how to read it. |
| Remove | **Remove the variable** | Takes it out of the data for the steps after. Nothing happens if it isn't there. | Nothing. |

### Names

- A name is what you would write between `{{` and `}}`: `subject`, `candidate.email`, or `item.[First name]` for a name with a space. The first part starts with a letter, `_` or `$`, then letters, numbers and underscores. Later parts can be any word, or a name in `[square brackets]`. Up to 100 characters and 8 parts.
- A dot reaches inside a variable. `candidate.email` changes (or adds) `email` inside `candidate`, and creates `candidate` if there is none. The rest of `candidate` is left as it was.
- Names are case sensitive: `Subject` and `subject` are different variables.
- `loop` and `lastError` are taken (the For each node and "on error" paths use them). So are the words the template language already uses: `if`, `unless`, `each`, `with`, `lookup`, `log`, `this`, `else`, `json`, `true`, `false`, `null`, `undefined`, because `{{each}}` couldn't be read back. Only the first part counts, so `candidate.each` is fine.
- `__proto__`, `constructor` and `prototype` are refused anywhere in a name: they would reach into JavaScript's own objects instead of the run's data.
- A list's items can't be reached by name or by position (`rows.0`). Change the whole variable instead, with **Set to**.
- The same name can appear in several changes. Each one sees the result of the ones above.

## How values are read

- A field that is **exactly one variable**, like `{{row.Amount}}`, uses the variable's own value, so a number stays a number and a list stays a list. This is how For each and If/Else read their fields too.
- **Anything else is filled in as text**: `Hello {{person.Name}}`. Variables written next to each other are joined as text, so `{{a}}{{b}}` with 5 and 5 gives `55`, not 10.
- A variable that **doesn't exist** fills in as empty text, as everywhere in the app. The Number, Yes / No and List or object types refuse an empty value instead.
- **Read the value as**, for **Set to** and **Add an item**:

  | Type | What it does |
  | --- | --- |
  | **Auto** | As above: one variable keeps its type, anything else is text. |
  | **Text** | Always text. A list or object becomes JSON text. |
  | **Number** | `10`, `-2.5` or `1,200`. Anything else is an error. |
  | **Yes / No** | `true`, `yes`, `y`, `on`, `1`, `checked` are yes; `false`, `no`, `n`, `off`, `0`, `unchecked` are no. Anything else is an error. |
  | **List or object** | JSON such as `[1, 2]` or `{"name": "Ada"}`, or a variable that already holds one. |

- Calculations are rounded to 15 significant digits, so `0.1 + 0.2` is `0.3`.
- A typed-in value can be up to 10,000 characters. Longer text belongs in a variable.
- When you save, a name and a value read as Number, Yes / No or List or object lose stray spaces. Text you set, add or find keeps them.

## When something can't be done

A change that can't be made fails instead of guessing. The node fails with the number of the change and the reason, **none of its changes are kept** (the data is as it was before the node), and the history shows the ones that had worked.

| What went wrong | What the history says |
| --- | --- |
| A number action on text | `Change 2: total is "abc", not a number.` |
| A text action on a list or object | `Change 1: tags is a list, not text. Use "Set to" to replace it first.` |
| **Add an item** to something that isn't a list | `Change 1: tags is "x", not a list. Use "Set to" to replace it with a list first.` |
| A variable to change isn't there (**Find and replace**, **Make upper / lower case**, **Trim spaces**, **Multiply by**, **Divide by**) | `There is no variable called total. Use "Set to" to create it first.` |
| Going inside text or a number | `"a" is text, so it can't have "b" inside it. Use "Set to" to replace it first.` |
| A value of the wrong type | `"maybe" isn't yes or no.` |
| Divide by zero, or a result too large to keep | `A number can't be divided by zero.` |
| The text to find is empty | `The text to find is empty.` |
| The variables get too big | `The variables are getting too big (over 1,000,000 characters in total). Use less data.` |

A node with only one change leaves out the `Change N:` part. Settings that can't work (no name, a bad number) are caught when you save. If a workflow with such settings is saved anyway, the run stops at the node with `Modify: …` and isn't retried, because a retry can't fix it.

## Variables

The steps after the node get the new data: every variable a change set, and everything else as it was. Later dialogs offer the variables a Modify node sets in their variable lists ("Added or changed by a Modify step"). Those lists only show what steps add, so removing a variable doesn't take it off them. When two steps set the same name, the one nearest to the dialog's node is the one described.

### In a For each loop

Every item starts from the data the loop received, plus the item and `loop`, so **a change lasts for that item only**: the next item starts again, and nothing is left after the loop. The steps after the Modify node, in the same item, see the change. What each item changed is collected in `{{json loop.results}}` after the loop (see `LOOP_AND_WEBHOOK_NODES.md`). A running total across items isn't supported, see "Limits".

## What happens during a run

1. The settings are checked on the server, because they come from the database and not only from the dialog.
2. The changes are made top to bottom on a copy of the data. A change builds a new copy of the variable it touches (and of the objects around it) and leaves everything else as it was, so a variable no change touched is the very same value afterwards.
3. If a change fails, the node fails (see above). With an **On error** path, the steps there run with `{{lastError.message}}`; without one the run, or the loop item, fails.
4. Otherwise the new data goes to the next steps.

Modify has **no Inngest step of its own**. Its result only depends on the data it receives, which Inngest has already saved, so a replay comes out the same. That matters inside loops: a run can use about 1,000 steps, and a node with a step costs one for every item. Modify costs none. The only steps around it are the live status messages (two, on the first item of a loop) and the history entries every node gets. The loop's up-front estimate knows this (`runLoop` in `inngest/functions.ts` leaves Modify out of its count).

## Limits

- **25 changes** per node. Add another Modify node for more.
- A typed-in value: **10,000 characters**. The values one node sets: about **1,000,000 characters** in total, and a **Find and replace** that would build more is refused before it is built. This stops a change that doubles a value, row after row, from filling the run's memory.
- **Find and replace is literal**: no patterns, and capital letters matter.
- **No conditions.** A change always runs. To make one only sometimes, put an **If/Else** in front.
- **No date maths**, and **no changing a list's items by position**. Build or change a list as a whole.
- **Nothing carries from one loop item to the next**, so a count or total across items can't be kept this way. Use `{{loop.results}}` after the loop, or `{{loop.succeeded}}`.
- **Secrets**: the result of a change to a variable whose name looks secret (it contains `authorization`, `apikey` or `api_key`, `token`, `secret`, `password` or `cookie`) is hidden as `••••••` in the history's Input and Output. Don't type a secret into a value: it is saved with the workflow and shown in the step's settings. Use a saved credential in the node that needs it.
- **Sharing.** What you type into a Modify node can be personal, so a workflow shared on **Explore** hides it: every typed-in value (what a row sets, adds, finds or replaces with) is shown empty, unless the row is **only** a `{{variable}}`, which points at an earlier step and is not anyone's data. The variable names, actions and types stay, so the page still shows what the step does. To show a value, tick **Safe to share. Show this value if the workflow is made public** on that row. It is off for every row until you tick it. A person who forks the workflow sees empty rows marked "The author hid this value when sharing", and every row starts private again in their copy. Email addresses and secret-looking link parameters are hidden in every node, even in a row marked safe. Workflows that were already shared are covered at once: the page and forks are made from the saved workflow each time.

## In the execution history

- The step reads **Changed subject, body; Removed phone**. More than three names read "Changed 5 variables".
- **Input** lists the changes in order: the variable, the action, and the new value (cut at 100 characters), or "Removed" / "Nothing to remove". When a change fails it lists the ones before it.
- **Output** holds the variables that changed, in full up to the history's usual size limit, with secret-looking names hidden. A variable the node removed appears in Input only.
- **Settings** is the node as it was configured for that run.

## Examples

| Goal | Variable | Action | Value |
| --- | --- | --- | --- |
| Write a message once | `subject` | Set to | `Hello {{person.Name}}` |
| Clean up an address | `person.Email` | Trim spaces, then Make lower case | |
| Strip bold marks from an AI answer | `gemini` | Find and replace | find `**`, replace with nothing |
| Sign a message | `body` | Add to the end | `Kind regards` |
| Work out a total | `total` | Set to, then Multiply by | `{{order.price}}`, then `{{order.quantity}}` |
| Take 10% off | `price` | Multiply by | `0.9` |
| Keep a yes or no | `vip` | Set to | `yes`, read as Yes / No |
| Start a list | `tags` | Add an item | `urgent` |
| Keep a record | `record` | Set to | `{"name": "{{person.Name}}"}`, read as List or object |
| Drop a private field | `person.Phone` | Remove the variable | |

### Try it

Add a **Manual trigger**, a **Modify** node and any step after it, run the workflow, and open the run history. Click the Modify step: **Input** lists each change and what it produced, **Output** shows the variables that changed.

## Code map

| File | What it holds |
| --- | --- |
| `features/executions/components/modify/config.ts` | The settings, the actions, the name rules, validation shared by the dialog and the run, the canvas line, the history note |
| `features/executions/components/modify/apply.ts` | The rules of a run: how values are read, how each change is made on a copy of the data (server only) |
| `features/executions/components/modify/executor.ts` | The run: checks the settings, applies the changes, reports them to the history, hides secret-looking results |
| `features/executions/components/modify/node.tsx`, `dialog.tsx` | Canvas node and settings dialog |
| `features/executions/lib/executor-registry.ts`, `config/node-components.ts`, `features/executions/node-labels.ts`, `components/layout/node-selector.tsx`, `features/executions/components/history/meta.tsx` | Where `NodeType.MODIFY` is registered: executor, canvas component, label, picker entry, history icon |
| `lib/workflow-variables.ts` | The variables a Modify node adds, for the lists in later dialogs; removes repeats of one name |
| `features/executions/lib/timeline.ts` | The history line ("Changed subject, body") |
| `features/executions/server/history.ts` | `isSecretKey`, shared with the history's own masking |
| `inngest/functions.ts` | The loop's up-front step estimate leaves Modify out. A stopped loop's message (`Item 2 of 3 failed at Modify: …`) doesn't repeat a name the step's own message already starts with |
| `features/executions/components/history/step-timeline.tsx` | The same for a failed item's line in the history |
| `prisma/migrations/20261209150000_modify_node` | Adds `MODIFY` to `NodeType`. Run `npx prisma migrate deploy` on any other database. |

### Adding another action

1. In `config.ts`, add the id to `ModifyAction`, an entry to `ACTION_GROUPS` (its `operand` decides which field the dialog shows), a word for the canvas in `VERBS`, and any new check to `changeProblem`.
2. In `apply.ts`, handle it in the `switch` in `applyChanges`, using `put` to write the result (it keeps the history and the size limit up to date).
3. Say what it does in the tables above.
