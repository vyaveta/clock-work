# Code node: how it works

**Code** runs a few lines of your own JavaScript on the data from the earlier steps and hands back what you return. Use it for what the other nodes can't do: filter rows, reshape a list, work out a total, format a date.

It is in the **Flow** group of the node picker (press **N** in the editor; searching for "javascript" or "code" finds it). It needs no credentials, API key or paid service: the code runs on your own server, in a sandbox.

## Example: text only the customers who have a phone number

```
Manual trigger → Google Sheets (read) → Code → For each item ─ Each item ──→ Send SMS
```

In the Code node, with **Save the result as** `customers`:

```js
return input.sheets.rows
  .filter((row) => row.Phone)
  .map((row) => ({ name: row.Name.trim(), phone: String(row.Phone).replace(/\s+/g, "") }))
```

Point **For each item** at `{{customers}}`, call each one `customer`, and use `{{customer.phone}}` and `{{customer.name}}` in **Send SMS**.

## Writing the code

| | |
| --- | --- |
| `input` | Everything the earlier steps produced, under the same names you use in other nodes: `{{webhook.body.email}}` is `input.webhook.body.email`. A name with a space is written `input.sheets.rows[0]["First name"]`. Click a variable under the code box to insert it. |
| `return` | What the later steps should use: text, a number, yes/no, a list or an object. Dates come out as text, a `Map` as an object, a `Set` as a list. Returning nothing, or a function, is an error. |
| **Save the result as** | The variable name (default `code`), used later as `{{code}}`. A name already taken by the workflow is replaced. |
| `console.log` | Also `info`, `warn`, `error` and `debug`. Shown under the test and in the step's **Input** tab in the run history. |
| `await` | Works, though there is nothing to wait for. |

Changing `input` inside the code changes nothing for later steps. Only what you return is passed on.

## Testing

**Try it** runs the code on the server in the same sandbox, on the made-up data in the box. It starts with placeholders for the variables found before the node; replace them with something realistic. Nothing is saved, and no data from real runs is used. One test at a time.

## What the code can't do

| Not available | Instead |
| --- | --- |
| The internet: `fetch`, `XMLHttpRequest` | Add an **HTTP Request** step before this one and read its result from `input`. |
| Packages: `require`, `import` | Write the few lines you need. |
| Waiting: `setTimeout`, `setInterval` | Use a **Wait** step. |
| Files, the server, its settings (`process`) and your saved credentials | Nothing: these are deliberately out of reach. |
| `Intl`, so `toLocaleString()` does not format numbers or dates for a country | Format them yourself. |
| `URL`, `URLSearchParams`, `atob`, `btoa`, `TextEncoder`, `structuredClone`, `Buffer`, `crypto` | Plain JavaScript. |

Dates use the **server's time zone**: your own computer's when you run the app locally, and UTC on most hosts.

## Limits

| What | Limit |
| --- | --- |
| Time | 2 seconds. A loop inside a built-in function, which can't be interrupted, is cut off at 6 seconds. |
| Memory | About 64 MB |
| Data from the earlier steps | 4 MB. All of it is given to the code, so fetch only what you need. |
| Result | About 1 MB |
| Console | 100 lines of up to 1,000 characters |
| Code | 20,000 characters |
| At once | 4 runs on each server instance. Others wait their turn. |

## When it fails

A mistake in the code fails the step with the reason and the line, for example `Code: line 3: TypeError: cannot read property 'value' of undefined`. The step is not retried, because the same code would fail the same way. It has the red **On error** output: the next step there can read `{{lastError.message}}`. Without it the run fails. In a **For each** loop set to **Skip it and carry on**, only that item is skipped.

While you watch a run in the editor, the reason also shows in red under the node, and if the run fails a message names the step. Code with no `return` at all is warned about before you run it, both under the code box and under the node.

## In a loop, and during a run

Inside **For each**, the code runs once for each item, with that item in `input` (for example `input.customer`), and the results are collected in `{{loop.results}}`.

The code runs as one saved step, so `Math.random()` and the current time are worked out once: a replay or a retry of a later step gets the same answer.

## Sharing a workflow

Public copies **leave the code out**: someone who copies the workflow gets an empty Code step that says why. Turn on **Keep the code in public copies** to share it, and only when it holds no keys, phone numbers or other private data. Shared code still has email addresses and secrets in links hidden, like other text.

**Read copied code before you run it.** It can't send anything anywhere by itself, but its result goes to the steps after it, such as an email or an HTTP request.

## How the sandbox works

The code runs in [QuickJS](https://bellard.org/quickjs/), a small JavaScript engine compiled to WebAssembly (the free, MIT-licensed `quickjs-emscripten-core` package), inside a separate worker thread:

- Only text crosses the boundary: the data in, the result and console lines out. No object, function or connection of the server is handed to the code.
- The thread starts with no environment variables, and is thrown away after each run, so nothing is left behind for the next one.
- Memory, stack depth and time are capped, and the thread is ended from outside if the engine doesn't stop by itself.

**The sandbox is inside the app's own server process.** No sandbox is perfect: a flaw in QuickJS or Node could expose the server, so keep those packages updated. If many strangers will run code on your app, move `runUserCode` into a small separate service that holds no database or keys. The node itself would not change.

## Setting it up

1. Apply the migration, which adds `CODE` to the node types: `npx prisma migrate deploy` (`20261222120000_code_node`).
2. Nothing else to configure. `next.config.ts` already has the two settings this node needs. `serverExternalPackages` keeps QuickJS out of the app's bundle: minified, it is a file Node can't read, and every Code step would fail in a production build, though not in development. `outputFileTracingIncludes` makes sure its files are deployed with the two routes that run code. **After your first deployment, run a test in a Code node once** to confirm it.

Each run uses your server's computing time, which counts against your hosting plan's limits.

## Where the code is

| File | What it does |
| --- | --- |
| `features/executions/components/code/sandbox-worker.mjs` | The worker thread: sets up QuickJS, runs the code, writes the messages for mistakes. |
| `features/executions/components/code/sandbox.ts` | Starts the thread, holds the limits, ends it. `runUserCode(code, input)` is the only way in. |
| `features/executions/components/code/executor.ts` | The step in a run. |
| `features/executions/components/code/config.ts` | Settings, their checks, and the made-up test data. |
| `features/executions/components/code/node.tsx`, `dialog.tsx` | The node on the canvas and its settings. |
| `features/executions/server/code-router.ts` | The **Run test** button. |
| `features/explore/server/public-data.ts` | Leaves the code out of public copies. |
