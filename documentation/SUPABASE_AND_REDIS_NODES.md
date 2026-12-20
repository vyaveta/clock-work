# Supabase and Redis nodes

**Supabase** and **Redis** read and write data from a workflow, once or for each item of a list. They are in the **Databases** group of the node picker, with the usual input, output and red **On error** output.

Both work with **the user's own project or server**, and nothing goes in `.env`: each user saves their own Supabase key or Redis connection under **Credentials**, in the **Databases** group.

| | Supabase | Redis |
| --- | --- | --- |
| Good for | Tables: save every scraped job, look up a customer, mark rows done | Small, fast things: "have I done this already?", counters, queues, values that expire |
| Costs | Nothing from Clock Work. Supabase has a free plan. | Nothing from Clock Work. Upstash and Redis Cloud both have a free plan. |
| Does | Get, add, update, add-or-update and delete rows, and run a database function | Get, save and delete keys, count, set expiry, push and pop lists, save fields, find keys, publish |
| Talks to | `https://<project>.supabase.co`, over its REST API | A `redis://` or `rediss://` server, over the Redis protocol |
| Added to the app | No new package: plain `fetch` | No new package: a small Redis client (`features/databases/server/redis.ts`) |

> Both node types need one database migration, `20261218120000_supabase_redis_nodes`, which only adds names to the lists of node and credential types. Run `npx prisma migrate deploy` once per database. Until it has run, the two credential types cannot be saved and the two nodes cannot be saved in a workflow.

---

## Supabase

### Set up once

1. In the Supabase dashboard open **Project Settings > API Keys** for the project to use. A free project is enough.
2. Copy a **secret key** (starts with `sb_secret_`), or the older **service_role** key under *Legacy API keys*.
3. In Clock Work: **Credentials**, **New credential**, **Supabase** under **Databases**. Paste the key and the **project URL** (like `https://abcdefghijklmnopqrst.supabase.co`). The dashboard link of the project, from the browser's address bar, works as the URL too: the project is read out of it. The same steps are shown beside the form.
4. Saving asks the project about itself (`/auth/v1/settings`), so a wrong key or a project that does not exist is refused at once. The credential then shows the project's short name and what kind of key it is. If Supabase cannot be reached, nothing is checked and the credential is saved as it is. Only an answer that clearly says the key or the project is wrong blocks saving.

**Which key.** A **secret** or **service_role** key skips row-level security: it can reach every row of every table, so it never leaves Clock Work and is never sent back to the browser, but anyone who gets hold of it has the same reach. A **publishable** or **anon** key is safer, but it only does what the project's row-level security policies allow, so adding or changing rows usually fails with a "permission" message. The form warns when the key pasted is one of these two.

A key belongs to **one project**. Moving a saved credential to another project means pasting that project's key too.

### The Supabase step

| Setting | What it does |
| --- | --- |
| **Supabase project** | The saved credential. |
| **What to do** | **Get rows**, **Add rows**, **Update rows**, **Add or update**, **Delete rows** or **Run a function**. |
| **Table** (or **Function**) | A name, like `jobs`. It is a fixed word: it cannot be filled in from the run's data, so data can never choose what is read or written. |
| **Schema** | Empty for `public`, the schema every project has. |
| **Which rows** (filters) | For Get, Update and Delete. Up to 20, all of which must match. See below. **Update** and **Delete** need at least one. |
| **What to get** | For Get: the **Columns** (empty for all), **Put in order by** one column (oldest or newest first), **How many rows** (up to 1,000, 100 if empty) and **Skip the first** rows. The two numbers can be variables. |
| **Values** | For Add, Update, Add or update and Run a function: one line per column (or function argument) with its value, **or** one variable that holds a row, or a list of rows (`{{item}}`, `{{apify.items}}`). |
| **If the row already exists** | Add or update: **Update the row** or **Leave it as it is**. **Match on** names the columns that make a row "the same row" (empty means the table's primary key). |
| **Get the saved rows back** | On by default: Supabase returns the rows it saved, so later steps can use them. Needs permission to read the table. Turn it off for a key that may add or change rows but not read them (when Supabase refuses a write for that reason, the step's error says so). |
| **Save the result as** | `supabase` unless you change it. |

**Filters.** Each one is a column, a comparison and a value: *is equal to*, *is not equal to*, *is greater than*, *is at least*, *is less than*, *is at most*, *contains*, *starts with*, *matches a pattern* (`*` stands for anything), *is one of* (values separated by commas, or a list variable), *is empty*, *is not empty*. *Contains*, *starts with* and *matches a pattern* ignore capital letters, and a `%`, `_` or `*` typed in the value stands for itself. A column inside a JSON column is written `data->>city`.

**Values.** Each value is a template. Exactly one `{{variable}}` keeps its type (a number stays a number, a list stays a list), the same as in For each, If/Else and Modify. The type next to a value can force it: **Auto**, **Text**, **Number**, **Yes/No**, **JSON** or **Empty (null)**. In **Auto**, a lone variable that has no value is saved as empty (NULL), not as the word "undefined".

### What later steps get

| Variable | Holds |
| --- | --- |
| `{{supabase.rows}}` | The rows, as a list. Use it in a **For each** step. For Add, Update and Delete: the rows that were saved or deleted. |
| `{{supabase.row}}` | The first row, or nothing when there are none. |
| `{{supabase.count}}` | How many rows came back. |
| `{{supabase.result}}` | Run a function only: whatever the function returned (a list, an object or one value). |

With **Get the saved rows back** off, `rows`, `row` and `count` are empty after a write. Each name is the name chosen in **Save the result as**.

### Examples

- **Save every scraped job.** Apify (or Job search), then **For each** over the items, then Supabase **Add or update** in `jobs`, matching on `url`, with the values `title`, `company` and `url` from `{{item}}`. A job seen twice is updated, not added twice.
- **Only email people who have not been emailed.** Supabase **Get rows** from `leads`, filter `emailed` *is equal to* `false`, then **For each** over `{{supabase.rows}}`, then Gmail, then Supabase **Update rows** with the filter `id` *is equal to* `{{item.id}}` and the value `emailed` = `true` (type Yes/No).

---

## Redis

### Set up once

1. Make a free database with a Redis service, for example [Upstash](https://console.upstash.com/redis) or Redis Cloud.
2. Open the database and copy its **connection URL**. It looks like `rediss://default:password@your-host.upstash.io:6379` and holds the password. If it starts with `redis://` and the service needs an encrypted connection (Upstash does), change that to `rediss://` with two s.
3. In Clock Work: **Credentials**, **New credential**, **Redis** under **Databases**. Paste the URL and save. The same steps are shown beside the form.
4. Saving **connects** to the database and checks that it answers, so a wrong address or password is refused at once. If the connection cannot be made, the credential is **not** saved (unlike a key checked over the web, a Redis address that cannot be reached is almost always a mistake worth hearing about now). The credential then shows the URL with the password hidden.

The database has to be **reachable over the internet**: Clock Work connects from its own servers. Addresses that only exist on your own computer or network (`localhost`, `192.168…`, `10.…`, names ending in `.local` or `.internal`) are refused, and so is a name that resolves to one of them.

### The Redis step

| Setting | What it does |
| --- | --- |
| **Redis connection** | The saved credential. |
| **What to do** | One of the actions below. |
| **Key** | The key (or the pattern, or the channel). It can hold variables: `user:{{item.id}}`. For **Delete keys**: one key per line, or one variable that holds a list of keys. |
| **Save the result as** | `redis` unless you change it. |

| Group | Action | What it does | Other settings |
| --- | --- | --- | --- |
| Values | **Get a value** | Reads the text saved under a key. | |
| | **Save a value** | Saves text under a key, replacing what was there. | **Key expires after** (seconds, minutes, hours or days; empty is never), **Only if the key isn't there yet** |
| | **Delete keys** | Removes keys, whatever they hold. Exact names: a `*` is not a pattern here. | Up to 100 keys |
| Counters | **Add to a counter** | Adds a whole number (negative to count down). A key that isn't there yet starts at 0. | **Add** (default 1), **Counter expires after** (only applies when the counter is created) |
| Expiry | **Set or remove expiry** | Makes a key disappear after a while, or keeps it for good (leave the time empty). | **Expires after** |
| Lists | **Add to a list** | Puts an item at the start or the end. A list that isn't there yet is made. A list variable adds every item. | **Which end of the list** |
| | **Take from a list** | Removes the first or the last item and gives it to the next steps. | **Which end of the list** |
| | **Read a list** | Reads items without removing them. | **From position** and **To position** (0 is the first item, -1 the last), **Bring back at most** (up to 1,000) |
| Hashes | **Save fields** | Saves several named fields under one key, like a small record. | **Fields to save**: typed in, or one variable that holds an object (`{{item}}`; fields with no value are skipped) |
| | **Read fields** | Reads the fields under a key, all or the ones named. | **Fields to read**, one per line (up to 100) |
| Find | **Find keys** | Lists the keys whose name matches a pattern: `*` is anything, `?` one character, `[ab]` a or b. | **Bring back at most** (up to 1,000) |
| Messages | **Publish a message** | Sends a message to everyone listening on a channel. It is not saved. | |

Values are **text**. A number or a list is saved as its text (a list as JSON), and the `json` output below turns it back.

### What later steps get

| Action | Variables |
| --- | --- |
| Get a value | `value` (text, or nothing), `json` (the value read as JSON, when it is JSON), `exists`, `ttl` (seconds left, when it expires) |
| Save a value | `saved` (`false` when **Only if the key isn't there yet** found it there), `key` |
| Delete keys | `deleted` (how many were removed) |
| Add to a counter | `value` (the number now), `created` (`true` when the key was new) |
| Set or remove expiry | `applied` |
| Add to a list | `length` |
| Take from a list | `value`, `json`, `empty` (`true` when the list had nothing) |
| Read a list | `items` (a list, for **For each**), `length` (of the whole list), `count`, `truncated` |
| Save fields | `added` (how many fields were new) |
| Read fields | `fields` (by name), `count`, `exists` |
| Find keys | `keys` (a list, for **For each**), `count`, `truncated` |
| Publish a message | `receivers` |

Each is under the name chosen in **Save the result as**, like `{{redis.value}}`.

### Examples

- **Skip what was already done.** Redis **Save a value**, key `emailed:{{item.email}}`, value `1`, **Key expires after** 30 days, **Only if the key isn't there yet**. Then an **If/Else** on `{{redis.saved}}` *is true*: it is `true` the first time (go on and send) and `false` for an address seen before (skip).
- **Count sign-ups.** Redis **Add to a counter** on `signups`, then show `{{redis.value}}` in a Discord message.
- **A work queue.** One workflow **Adds to a list** `queue:jobs` (end). Another, on a schedule, **Takes from a list** (start), and carries on only when `{{redis.empty}}` is `false`.

---

## In a loop, and when something goes wrong

Both nodes work inside **For each**: each item runs the step once, with its own values. A step records what it asked for (the table or key, the filters, a short preview of the values) in the run history, **before** it sends anything, so a step that fails still shows what it tried. Keys, passwords and values whose name looks secret (`password`, `token`, `api_key`…) are hidden there. The line under the step says what happened: *Got 12 rows from jobs*, *Updated 1 row in leads*, *Get a value: user:7 (not found)*, *Add to a counter: hits (now 41)*.

Problems that a second try would only meet again stop the step at once: a wrong key or password, a table or function that does not exist, a column that is wrong, a row that breaks a rule of the table (a duplicate of a unique value, a missing required column), a permission the key lacks, a Redis command that is refused (like adding to something that is not a number), an answer too big to keep. Trouble that may pass (a busy or unreachable server, a timeout) is tried again by the run, as with every node.

**Nothing is added twice.** When a request was sent and **no answer came back**, it may or may not have been done. Steps that would then do it twice are **not** tried again, and say so: *Add rows* and *Run a function* in Supabase; *Add to a counter*, *Add to a list*, *Take from a list*, *Publish a message* and *Save a value* with **Only if the key isn't there yet** in Redis. Check the project or server, then run again. Steps that end up the same however often they run (reading, deleting, updating, add-or-update, saving a value) are tried again.

Like every node, both can use the red **On error** output, so a failed item can be handled instead of stopping the run.

## Rules worth knowing

- **Where they connect.** Supabase: only `https://<project>.supabase.co` (or `.supabase.in`), taken from the saved credential, never from the run's data, and redirects are not followed. Redis: only addresses that resolve to **public** internet addresses; the connection goes to the checked address itself, and an encrypted connection (`rediss://`) checks the server's certificate against its name. The first thing sent to a Redis server is a fixed `PING`: the password is sent only after the server has answered like Redis, so a step can never hand it to something that merely listens on that address.
- **Data never chooses the target.** Table, schema, function and column names, and the Redis action, are fixed in the step. Values travel as separate parts of the request, so a value cannot change what a request means.
- **Filters cannot widen by accident.** A filter whose variable came out empty stops the step instead of matching the wrong rows. *Update rows* and *Delete rows* need at least one filter. *Is one of* an empty list matches nothing.
- **Secrets.** A key or connection URL is read inside the step that uses it, never returned from it (what a step returns is kept by Inngest), never shown in the history, and never sent back to the browser. Redis connection URLs are shown with the password hidden.
- **Public workflows.** A workflow shared on Explore, and a fork of it, keep a database step's action and settings but lose the author's table, column, function and key names, filters, values and the project or server chosen, unless the setting points at an earlier step (`{{item.id}}`).

### Limits

| | Limit |
| --- | --- |
| Supabase: rows read or added in one step | 1,000 (use **For each** for more) |
| Supabase: what one step reads back or sends | 2 MB each |
| Supabase: filters, typed-in columns | 20, 60 (a row that comes from a variable may have up to 200 fields) |
| Supabase: a request's web address | 7,000 characters |
| Supabase: time for an answer | 30 seconds |
| Redis: a key | 512 characters |
| Redis: a value | 1 MB (all the values of one step together: 2 MB) |
| Redis: items read, keys found | 1,000 |
| Redis: keys deleted, hash fields | 100 |
| Redis: expiry | up to 10 years |
| Redis: what one step hands on | 3 MB |
| Redis: finding keys | uses `SCAN` (never `KEYS`, which can stop a server): at most 400 rounds and 20 seconds |

## Known limits

- Redis is spoken with the plain Redis protocol: no cluster, no sentinel, no scripts and no streams. Pub/Sub can publish, not listen. Redis' REST API (Upstash's "REST URL") is not used: use the normal connection URL.
- Supabase uses the REST API of the project, so **row-level security applies** unless the key is a secret or service_role key. Functions are called with named arguments. Joins and other advanced queries belong in a database function.
- A free Supabase project is **paused** after a week without use. Steps fail until it is restored in the dashboard.
- There is no live test button: run the workflow, or just the step, and read the run history.

## Code map

| What | Where |
| --- | --- |
| Supabase address and key kinds (browser and server) | `features/databases/supabase.ts` |
| Supabase request sender and key check | `features/databases/server/supabase.ts` |
| Supabase step: settings and checks / request builder / run / dialog / node | `features/executions/components/supabase/` (`config.ts`, `request.ts`, `executor.ts`, `dialog.tsx`, `node.tsx`) |
| Redis address parsing and masking | `features/databases/redis.ts` |
| Redis client (protocol, connection, address checks) | `features/databases/server/redis.ts` |
| Redis step: settings and checks / command builder / run / dialog / node | `features/executions/components/redis/` (`config.ts`, `commands.ts`, `executor.ts`, `dialog.tsx`, `node.tsx`) |
| Values read as a type, variables filled in | `features/executions/components/modify/apply.ts` (`resolveTemplate`, `readAsType`) |
| The credential types and the check on save | `features/credentials/credential-types.ts`, `features/credentials/server/routers.ts`, `features/credentials/components/credential-form.tsx` |
| The line in the run history | `features/executions/lib/database-note.ts`, used by `features/executions/lib/timeline.ts` |
| Variables offered to later steps | `lib/workflow-variables.ts` |
| Cleared from shared workflows | `features/explore/server/public-data.ts` |
| Node type, credential type, migration | `prisma/schema.prisma`, `prisma/migrations/20261218120000_supabase_redis_nodes/` |
| Registered in | `features/executions/lib/executor-registry.ts`, `config/node-components.ts`, `components/layout/node-selector.tsx`, `features/executions/node-labels.ts`, `features/executions/components/history/meta.tsx` |
