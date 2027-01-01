# Secret Keeper

**Secret Keeper** in the sidebar keeps passwords, PINs, Wi-Fi passwords and private notes. People type "my password for go Bibo is xyz333" and later "what's my Goibibo password?". Everything is locked in their browser before it is saved, and no AI is involved.

Admins can see all of this drawn out under **Admin → Documentation → Secret Keeper → Visual guide**.

## Set up once

Nothing. There is no migration, no new package and no new setting. It uses `BETTER_AUTH_SECRET` (or `CREDENTIAL_ENCRYPTION_KEY`) and MongoDB, which the app has already.

---

## For people who use it

### The first time

1. **A database of your own.** The same Postgres URL as for Files and Life Quests works. pgvector isn't needed.
2. **A master password** of at least 10 characters. It never leaves the device.
3. **Three questions** and their answers, from a list or your own, for when the master password is forgotten.
4. **A recovery key**, shown once. It is the last way in.

### Every day

| Say | And it |
| --- | --- |
| "My password for Goibibo is xyz333" | Shows what it understood, and saves it after a press on **Save** |
| "goibibo: ada@example.com / xyz333" | Takes the username too |
| "Change my Goibibo password to New!456" | Replaces it, and keeps the earlier one under **Earlier** |
| "What's my go bibo password?" | Finds it, also with a typo |
| "And the username?" | Shows the same one again |
| "Make a strong password for Netflix" | Makes one up, to save |
| "Remember that the spare key is under the red pot" | Keeps a private note |
| "List everything", "delete my Goibibo password", "lock" | Does that |

A typo in the **name** is put right, and the card says what was typed. A **password is never changed**. Where it could be read in two ways, such as with a full stop at the end, both are offered.

The vault locks after 5 minutes without a touch, when the page is left, and with **Lock**. A password that is shown hides itself after 30 seconds.

### Forgot the master password?

Press **I forgot my master password**, and use one of these. A new master password is chosen afterwards.

- **The three questions.** All three have to be right. Capitals, spaces and full stops don't matter.
- **The recovery key.**

After 5 wrong tries at the questions they have to wait 1 day, then 2, 4 and 7. The master password and the recovery key work all the time.

**Without all three, nobody can open the vault.** Not the admin, and not whoever runs the site. It can only be deleted.

---

## How it is locked

One random 256-bit **vault key** locks every entry with AES-256-GCM. The vault key itself is kept three times, each time locked with something else:

| Lock | Made from | How |
| --- | --- | --- |
| Master | The master password | PBKDF2-SHA-256, 600,000 rounds, its own salt |
| Recovery | 160 random bits | HKDF. Nobody guesses 160 bits, so it needs no slow hash |
| Questions | The three answers **and** 32 random bytes that only the server has | PBKDF2, then HKDF with both halves |

So a new master password changes one small lock, and no entry has to be locked again.

### Why the questions need the server

"Favourite letter" has 26 answers and "favourite fruit" perhaps 50. With 12 colours that is 15,600 combinations. At 64 ms each (measured on a laptop, one at a time) a computer has tried them all in about 17 minutes.

So the answers make only half of a key. The other half is random and is kept by the server, which hands it out for a **proof** of the right answers, and counts the tries. Whoever steals the person's database has the lock without that half, and can't even start to guess.

### Who has what

| | The person's Postgres | The app's MongoDB | The browser, while open |
| --- | --- | --- | --- |
| Entries, with their names | Locked | No | Readable |
| The three locks | Yes | No | Yes |
| The server's half for the questions | No | Encrypted | For a moment |
| The questions | No | Encrypted | When asked |
| The answers, the master password | No | No | While typed |
| Wrong tries | No | Yes | Shown |

### Small things that matter

- **Every lock says what it is for** (AES-GCM "additional data": vault, entry, version). An entry can't be swapped for another, or put back to an older version under a newer number.
- **Entries are padded** to steps of 256 bytes, so their length doesn't tell the length of a password.
- **The open vault key can't be read back**, not even by the page (a non-extractable `CryptoKey`).
- **Locks with fewer rounds than 600,000 are refused**, so nobody can weaken one in the database.
- **Changing a lock needs the master password again**, and a proof to the server that the vault was opened.
- **Typing fields switch off** autocorrect, spell checking and autofill. Some browsers' spell checkers send text to the internet.

---

## The two leaks that were closed first

### Pika

Pika can send what it hears and sees to an online AI.

- It is **off on this page**: closed, its microphone and live conversation stopped, and its shortcut dead (`pika-dock.tsx`).
- The page is marked `data-pika="secret"` as well.
- On other pages Pika hides passwords in what people type before an AI gets it. That filter knew "my password is hunter2", but **not "my password for go Bibo is xyz333"**. Now it knows that, "hunter2 is my password", and PINs (`features/pika/lib/secrets.ts`).

### Sentry

Sentry was set up with `dataCollection: {}`, which allows **everything it can collect**. What really left was measured with a copy of the app and a stand-in for Sentry. The bodies of requests were not in the reports. **The sign-in cookie was**, in 127 of 137 of them, and whoever reads it can use the app as that person.

Error tracking stays on, without what it never needed:

| Way | What could get out | What stops it |
| --- | --- | --- |
| Cookies, in the whole app | Signing in as someone | `COLLECTED` and `withoutKeys` in `lib/sentry-report.ts` |
| Request bodies | Locks, and the proof of the answers | `ignoreIncomingRequestBody`, and `withoutKeys` once more |
| Session replay | The screen | `data-sentry-block` on the page and on its dialog |
| Replay and breadcrumb notes | Labels of pressed buttons | `beforeAddRecordingEvent` and `beforeBreadcrumb` drop them on this page |
| Timing of presses | The `aria-label` of a button | Names of entries are screen-reader text, never in a label |

With the new settings no report had a cookie, a password, an answer or a key, and a made-up error still arrived.

Reports from before this change may still have cookies in them. Changing `BETTER_AUTH_SECRET` would sign everyone out, but it also locks the saved credentials and the vaults' questions for good, unless `CREDENTIAL_ENCRYPTION_KEY` is set to the old value first. Deleting the rows of the `session` table signs everyone out too, and changes nothing else.

---

## What it can't protect against

- **The site itself.** The browser runs the code the site sends. Whoever takes over the site could send code that steals the master password. Every password manager in a web page has this limit.
- **Whoever runs the app, and the person's database, together.** Someone with both has both halves of the questions' lock, and can guess simple answers. The master password and the recovery key don't have this weakness.
- **Someone who is signed in as the person and knows their answers.** They get 5 tries. The owner sees it the next time they open the vault, and on devices with push messages at once.
- **A computer with a virus**, a browser extension that reads pages, or someone looking over a shoulder.
- **The clipboard.** What is copied stays there until something else is copied. Windows can also keep a history of it.
- **Odd sentences.** There is no AI, so some aren't understood. That is why nothing is saved without a look at it.

---

## Why it was done this way

| Instead of | Because |
| --- | --- |
| Not a **vector database with an AI** (RAG) | The numbers for a meaning are made from readable text and give some of it away. The text would go to an AI for the answer. And an AI can change a letter of a password. A few hundred entries are searched in the page in an instant |
| Not **the app's own key**, as for credentials | The server needs to read credentials to run workflows. It never needs to read these |
| Not **Argon2id** | It is stronger against graphics cards, but browsers don't have it, so it would be a download inside the most sensitive page. PBKDF2 is built in |
| Not **an account reset by email** | Then the server could open every vault |
| **Patterns**, and not a small AI in the browser | It is a download of many megabytes to do what patterns do for short sentences. It could be added for odd questions, and would only ever find an entry |
| **Locked on leaving the page** | Pika is back on the next page |

---

## If something goes wrong

| It says | What to do |
| --- | --- |
| The database with your vault is not connected | Save the same connection URL under Credentials again |
| This was changed somewhere else | It is open in another tab. Lock the vault and open it again |
| An entry couldn't be opened | Something else changed it in the database. Restore it from a backup of the database |
| The questions for this vault are not here any more | The app's MongoDB was changed or emptied, or the app's secret was changed. Use the master password or the recovery key, then set new questions under **Security** |

---

## For developers

| Where | What |
| --- | --- |
| `features/keeper/lib/crypto.ts` | Every lock and key. Only Web Crypto |
| `features/keeper/lib/read.ts` | Understanding a sentence |
| `features/keeper/lib/find.ts`, `words.ts` | Finding an entry, typos, names of services |
| `features/keeper/server/library.ts` | The tables in the person's Postgres |
| `features/keeper/server/questions.ts`, `tries.ts` | The server's half, and counting tries |
| `features/keeper/hooks/use-vault.ts` | The open vault, and locking it when idle |
| `app/api/secret-keeper/route.ts` | The only way in and out |

The tables are `clock_work.keeper_vaults` and `clock_work.keeper_entries` in the person's Postgres. MongoDB has `secret_keeper` (which database), `keeper_questions` and `keeper_tries`.

Tests: `npm run test:keeper`. The password filter of Pika is in `npm run test:pika`.

### Not there yet

Importing from a browser, an encrypted backup file, sharing, and moving a vault to another database.
