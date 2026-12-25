# Files: talking to Pika about a PDF or a Word file

**Campaigns → Learning → Files** is where people add a PDF or a Word file and talk about it with [Pika](./PIKA.md). Pika explains it, answers questions by text or by voice, quizzes them on it, and shows the page each answer comes from.

The text of the files is kept in a **vector database that belongs to the person**, not to Clock Work. They make one for free, and paste its connection URL under **Credentials**, as a **Postgres database**. [Life Quests](./LIFE_QUESTS.md) can use the same one. The AI that explains is their own too. Nothing is added to `.env`.

## Set up once

```
npx prisma migrate deploy
```

Then restart the app. Migration `20261223180000_file_chats` adds a kind of credential (Postgres database) and two tables for the limits. It changes no data that is there. Until it has run, nobody can save a database, and the limits stay at 10 files and 50 pages.

---

## For people who use it

The page asks for two things the first time, one after the other. Pika explains both when asked: "How do I make a free database?" or "How do I connect an AI?"

### 1. A vector database

| | [Neon](https://neon.com/faqs/free-plan-limits-and-quotas) (the easiest) | [Supabase](https://supabase.com/pricing) |
| --- | --- | --- |
| Free | 1 GB, without a card | 500 MB |
| When it isn't used | Sleeps after 5 minutes. The next question takes a few seconds longer | Paused after about a week. Start it again from its dashboard |
| What to copy | **Connect** on the project's page, then the connection string | **Connect**, then **Session pooler**, with your database password filled in |

These were their own numbers in December 2026.

**Any other Postgres works** if it has the `vector` extension (pgvector), can be reached over the internet and is encrypted. The user in the URL has to be allowed to make tables. For a server of your own with a certificate nobody else knows, put `?sslmode=no-verify` at the end of the URL.

Clock Work connects when the URL is saved, and says what is wrong if it can't use it. It makes a part of its own in the database, called `clock_work`, with the first file. It touches nothing else in there, so a database that is used for other things is fine.

### 2. An AI

Any AI that Pika can think with will do, on the person's own key: Gemini and Groq have a free tier. When one runs out, the next one in [Pika's list](./PIKA.md#when-one-runs-out) answers instead, and Pika says so.

**A Gemini key is the best start.** Gemini, and Cloudflare AI, can also work out what each part of a file is *about*. With one of them Pika finds "you may cancel with three months' notice" for the question "how do I get out of this?". Without them it finds things by their words, in all their forms.

**Without any AI** Pika can't explain, but it still shows the parts of the file that fit a question best.

### Adding files

Drop them anywhere on the page, or press **Choose files**. One file on its own opens at once, and Pika starts explaining it.

- **PDF and Word (`.docx`)**, up to 60 MB. An old `.doc`, a file with a password, a damaged one and one without text are refused, each with what to do about it.
- **A scan can't be read:** its pages are pictures. If only some pages are, the rest is read and Pika says how many it couldn't.
- **Page numbers in Word files** come from Word itself where the file has them. Otherwise they are worked out from the length of the text, and shown as "about p. 3".
- **The file is read on the person's own device** and never uploaded. Only its text goes to their database.

### Talking about them

| Do this | And Pika |
| --- | --- |
| **Explain it to me simply**, **What are the key points?**, **Quiz me on it** | Does that with one press |
| Type a question, or press the orb and say it | Answers in writing, and also aloud if you spoke |
| Press a mark like **p. 4** in an answer | Shows what the file says there, with the sentence marked |
| Press a part under **In this file** | Explains that part |
| Ask about "page 12" or "chapter 3" | Reads exactly that |
| Open **All files together** | Answers from all of them, and compares them |
| **Start over**, under **⋮** | Forgets the conversation. The file stays |

Every conversation is kept, and goes on where it stopped, on any device.

**From any other page,** in Pika's panel: "What does my lease say about the deposit?", "Quiz me on my biology notes file", "Open my files", "How many files can I add?"

### How many, and how long

Everyone can keep **10 files** at a time with up to **50 pages** each, unless an admin has changed that. Removing a file makes room for another, and deletes its text and its conversation from the database.

### If something goes wrong

| It says | What to do |
| --- | --- |
| Its database isn't connected any more | Save the same connection URL under Credentials again. The files are back at once |
| Not all of it arrived | The page was closed too early. Remove the file, and add it again |
| Finding things by their meaning has to wait | The free allowance for that is used up. Questions work already; press **Try again** later |
| Your database is full or over its plan | Remove files, or use another database |
| The text of this file is not in your database any more | The database was emptied from outside. Remove the file here, and add it again |

A credential that has files in it says so before it is deleted. Deleting it leaves the text in the database.

---

## For admins

Open **Admin panel**.

- **Everyone:** the **File limits** card has **Files per account** (0 to 1,000) and **Pages in one file** (1 to 10,000). Tick **No limit** to have none. **0 files** switches adding off; people can still talk about the files they have.
- **One account:** open its **⋯** menu and choose **File limits…**. For each number pick **Same as everyone**, **Only [a number]** or **No limit**.
- If some accounts have their own numbers, a checkbox on the card makes them follow everyone's again.

A change counts from the next file on. Files that are over a lowered limit stay, and can still be asked about. **Admins are never limited.** The account list shows how many files each account has, never their names or what is in them.

---

## Privacy

| What | Where it is |
| --- | --- |
| The file itself | Only on the person's device |
| Its text, and the conversations about it | In their own vector database |
| Its name, length, headings, and which database it is in | In Clock Work's MongoDB, in `learning_files` |
| The connection URL | In Clock Work's database, encrypted. It never goes back to the browser, and never to an AI |

- **The AI that answers** gets the question, the end of the conversation, and the parts of the file that matter for it. For "explain it" that is as much of the file as the AI takes at once.
- **Gemini or Cloudflare** gets the whole text once, to work out what each part is about. Google may use what is sent on Gemini's free tier to improve its products, so for a confidential file use a key with billing on.
- A few PDFs, mostly in Chinese, Japanese or Korean, need a table of letters that the browser gets from the public address jsDelivr. Nothing about the file is sent there.

---

## How an answer is found

1. **Cutting.** The text is cut into passages of about 250 words, at the end of a sentence, never across two pages. Each keeps its page and the heading it stands under.
2. **Numbers.** Gemini (`gemini-embedding-2`, 768 numbers) or Cloudflare (`bge-m3`, 1,024) turns each passage into numbers that say what it is about. This goes on in the background, and is not waited for.
3. **Searching.** A question is looked up in two ways: by its words (Postgres full-text search) and by its meaning (pgvector). The two lists are joined, and a rare word counts more than one that is everywhere. "And its door code?" is read together with the question before it.
4. **Answering.** The best passages go to the AI, numbered, with the request to say which one each thing is from. The numbers become page marks. A short file goes whole, and for "explain it" a long one is shown from beginning to end.

A file keeps the numbers of the service that made them, because those of two services can't be compared. If that key is gone, its files are found by their words.

---

## For developers

| Where | What |
| --- | --- |
| `features/documents/client/` | In the browser: reading a file (`read.ts`), adding it (`adding.ts`), the conversation (`talk.ts`) |
| `features/documents/lib/` | Plain functions, tested on their own: PDF and Word to text, cutting, understanding a question (`question.ts`), joining the lists (`rank.ts`), the prompt, the page marks |
| `features/documents/server/service.ts` | Adding, embedding and removing files. **The limits are enforced here** |
| `features/documents/server/look.ts`, `ask.ts` | Finding the passages, and answering |
| `features/documents/server/library.ts` | Every query that runs in the person's database |
| `features/documents/limits.ts` | The limits and what is said about them, shared by the server and the screens |
| `features/databases/` | Connection URLs, and connecting to a database that belongs to somebody else |
| `features/pika/lib/guides.ts` | The steps for Neon, Supabase and Gemini. Pika, the Files page and the credential form all show these |
| `app/api/campaign/learning/files/` | Everything that goes to the person's database. Quick reads are in the `files` tRPC router |

**In the person's database** (`clock_work`): `passages` (file, position, page, heading, text, numbers, words) and `messages` (conversation, who, text, which AI, sources). **In the app's:** `file_limits` (one row for everyone) and `user_file_limits` (one row for each account with its own). As with the run limits, -1 means no limit and an empty field "same as everyone".

**A connection URL is typed by users,** so `features/databases/server/postgres.ts` looks the host up itself, refuses private networks, connects only to the address it checked, always encrypts, checks the certificate, and caps time and size. Use `withPostgres` for anything like it, and never `pg` directly.

**To add a service that makes the numbers,** add it to `EMBEDDERS` in `features/documents/server/embed.ts` with a `mark` of its own.

**When Neon or Supabase change their free plans,** change the numbers in `guides.ts` and in the table above.

Tests: `npm run test:files`. They use a Postgres that runs inside the test, so they need no database and no key.
