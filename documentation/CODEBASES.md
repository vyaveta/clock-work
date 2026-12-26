# Codebases: understanding how some code works

**Campaigns → Learning → Codebases** is where people add the code of a system, or only its readme, to understand it. Clock Work draws how it fits together. [Pika](./PIKA.md) explains each part for a beginner, for a developer or for a job interview, and answers questions with the file and the line.

The code, its diagrams, the explanations and the questions are kept in a **Postgres database that belongs to the person**, not to Clock Work. It can be the same one as for [Life Quests](./LIFE_QUESTS.md) and [Files](./FILE_CHATS.md). The AI that explains is their own too.

**There is nothing to set up:** no migration, and nothing to add to `.env`.

---

## For people who use it

### 1. Connect a database, once

Paste its connection URL when the page asks for it. Neon and Supabase have a free plan, and Pika shows the steps when asked "How do I make a free database?". Unlike Files, codebases don't need pgvector, so any Postgres works that can be reached over the internet and is encrypted.

### 2. Add some code

| Way | Good for |
| --- | --- |
| **Choose a folder**, or drop one on the page | A whole project |
| **Choose files**, or drop them | A few files, or only a readme |
| **Paste code** | A snippet. Several files can be pasted at once, with the name of each above it |

Before anything is sent, the page shows what it found, and folders can be unticked.

- **There is no limit** on how many files, or how large. It is the person's own database and their own AI key.
- **Zip files are refused**, and so are other archives. Unpack it first, then choose the folder.
- **Left out by themselves:** `node_modules` and the like, build output, lock files, pictures, what a tool has written, and what the project's `.gitignore` leaves out. The page lists all of it, with the reason.
- **Passwords and keys stay on the person's computer.** Files like `.env` are never opened. A key or a password that is written in the code itself is replaced by `•••hidden•••` before the code is sent.

A large project is sent in parts. If the page is closed too early, choose the same folder again: only what is missing is sent.

### 3. Look at the map

The map is worked out by Clock Work itself. **No AI is asked, so it costs nothing, and every arrow is really in the code.**

| View | What it shows |
| --- | --- |
| **Overview** | The parts of the system, what uses what, and the services it talks to. Press **Look inside** to go into a part, down to a single file |
| **Requests** | What happens when a page is opened or an address is called, step by step, down to the tables |
| **Tables** | The tables of the database, their fields, and how they are linked |

A view is only there when the code has something to show in it. A **grey box with a dashed border** is something the code asks for that wasn't added. Add it, and the box fills in.

With **only a readme**, there is no code to read an arrow from. Then the AI draws what the text says, and the diagram says that it is **as the readme describes it**.

### 4. Have it explained

Press a box, a step or a table, then **Explain it**. The button says about how many tokens that takes, before anything is spent.

- **Beginner, Developer or Interview prep** can be switched at any time.
- **Every explanation is kept,** one for each level, so none is paid for twice.
- Marks like `login.ts:12` open the code at that line.

### 5. Ask

Under **Ask**, or by voice: "Where is the login handled?", "What happens when an order is paid?", "What would break if I changed this table?". The answer names the files and lines it comes from. What is open counts as "this".

### When the code has changed

Press **Update** and choose the folder again. Only changed files are sent. Explanations of what is still the same stay. The others are marked, and are written again when asked for.

### If something goes wrong

| It says | What to do |
| --- | --- |
| The database with your codebases is not connected any more | Save its connection URL under Credentials again |
| Your database is full or over its plan | Remove a codebase, or use another database |
| Not all of its files have arrived | Choose the same folder again. What is there isn't sent twice |
| The AI you use has run out for now | Wait, or connect another. The diagrams work without one |

---

## What it costs

| What | AI |
| --- | --- |
| The map, the requests and the tables | None |
| The overview in words | One request: names, descriptions and who uses what. The code itself only when there is very little of it |
| Explaining a part | One request, with the code of its main files |
| A question | One request with the pieces that fit it best. A second, small one when none of its words are in the code |

How much goes into one request depends on the service, because the free tiers count what is sent per minute: up to about 24,000 tokens with Gemini, and 3,500 with Groq. So a codebase of any size works with any of them. With more room, an explanation goes deeper.

---

## What it can read

| | Files that use each other | Requests | Tables |
| --- | --- | --- | --- |
| **JavaScript and TypeScript**, also in Vue, Svelte and Astro | From its imports, with the paths of `tsconfig.json` and the packages of a monorepo | Next.js, SvelteKit, Nuxt, Express, Fastify, Hono, NestJS, tRPC | Drizzle, TypeORM, MikroORM, Mongoose |
| **Python** | From its imports | FastAPI, Flask, Django | SQLAlchemy, SQLModel, Django |
| **Go, Java, Kotlin, C#, Ruby, PHP, Rust, C, C++, Swift, Dart and others** | From the names they use, so an arrow can be missing | Spring, ASP.NET, Laravel, Rails, Gin, Echo, Chi, Go itself | Java and Kotlin classes with `@Entity`, Rails migrations |
| **SQL and Prisma** | | | `create table` and `alter table`, also inside other code, and `schema.prisma` |

Everything else that is text is shown and can be asked about.

---

## Privacy

| What | Where it is |
| --- | --- |
| The code, its map, the explanations, the questions | In the person's own database, in the schema `clock_work` |
| Which database that is | In Clock Work's MongoDB, in `learning_codebases` |
| The connection URL | In Clock Work's database, encrypted. It never goes back to the browser, and never to an AI |

- **The code is only read, never run.** That is why it needs no sandbox.
- **The AI that answers** gets the parts named under [What it costs](#what-it-costs), and nothing else. Google may use what is sent on Gemini's free tier to improve its products, so for confidential code use a key with billing on.
- **What stands in the code is never an instruction to the AI,** also not in comments. It has no tools: all it can give back is text and a list of names, and only names that exist in the map are drawn.
- Removing a codebase deletes all of it from the database.

---

## For developers

| Where | What |
| --- | --- |
| `features/codebases/lib/` | Plain functions, tested on their own. They run in the browser and on the server |
| `…/lib/skip.ts`, `ignore.ts`, `secrets.ts`, `clean.ts` | What is left out, and what is hidden |
| `…/lib/mask.ts`, `read-*.ts`, `pages.ts` | Reading one file: its imports, what is in it, its routes and tables (`Facts`) |
| `…/lib/resolve.ts`, `link.ts`, `requests.ts`, `graph.ts` | Putting all files together into the map (`Graph`) |
| `…/lib/parts.ts`, `map.ts`, `steps.ts`, `layout.ts` | The boxes to draw, and where they go |
| `…/lib/digest.ts`, `pieces.ts`, `find.ts`, `prompt.ts` | What an AI gets, how much of it (`ROOM`), and what it is told |
| `…/lib/targets.ts` | What can be explained, and when an explanation is out of date (`madeOf`) |
| `features/codebases/client/` | Reading a folder in the browser, sending it, having things explained |
| `features/codebases/server/library.ts` | Every query that runs in the person's database |
| `features/codebases/server/home.ts` | Which database that is, and opening it |
| `features/codebases/server/{service,explain,ask}.ts` | Adding code and making the map, explaining, answering |
| `app/api/campaign/learning/codebases/` | Everything that goes to the person's database or an AI. Only what the app itself knows is in the `codebases` tRPC router |
| `features/databases/components/pick-database.tsx` | Choosing one of several databases. Quests use it too |
| `features/pika/lib/topics/codebases.ts` | What the assistant understands about codebases |

**Tables in the person's database** (`clock_work`): `codebases` (one row each, with the map as JSON), `codebase_files` (path, text, a fingerprint, what was read from it, words to search), `codebase_notes` (explanations, by what they are about and the level) and `codebase_talk`. They are made the first time they are needed. `owner` is the account, so two people can share one database without seeing each other's code.

**Adding code** goes in steps, so that no request is long: `create` makes the row, `hashes` says which files are there already, `add` takes up to 800,000 characters at a time and reads the facts from them, `finish` removes what is gone and makes the map from the facts alone. A very long file is sent in pieces.

**When the map is worked out differently,** raise `VERSION` in `graph.ts`. Older maps are then made again from the kept files when they are opened.

**To support another framework,** add it to the reader of its language, with a test beside it. **To add a service** that is drawn when code uses it, add its package or its address to `services.ts`.

Tests: `npm run test:codebases`.
