# Money

**Money** under Campaigns remembers who you paid, how much, when, and with which transaction ID: a dentist you pay off in parts, rent that goes out on another day each month, a friend now and then. You can write payments down yourself, tell Pika about them with a screenshot and a voice message, or let another app send them.

Admins can see all of this drawn out under **Admin → Documentation → Money → Visual guide**.

## Set up once

Nothing in the app: no migration, no new package, and no new setting. The tables are made in each person's own database the first time they open the page.

For the address in the API guide to be right, `NEXT_PUBLIC_APP_URL` has to be the public address of the site.

Each person needs:

1. **A database of their own.** The same Postgres URL as for Files, Life Quests and Secret Keeper works. Neon and Supabase have free ones.
2. **An AI, for the chat only.** A free Gemini or Groq key under Credentials is enough, and both can also hear and see. Everything else works without an AI.

---

## For people who use it

### The three kinds

| Kind | For | Shows |
| --- | --- | --- |
| A fixed amount | Dentist, a loan, a course | How much is paid, how much is left, and a line that climbs to the total |
| Every month | House rent, school fees | Each month as paid, partly paid, not paid or not due yet, with the day and the transaction ID |
| Now and then | Groceries, a mechanic | The history, and what was spent in each month |

### Telling Pika

Open **Money chat**. Share the Google Pay screenshot, hold the microphone, say "this is for the dentist", and let go.

- **Hold** to record, **let go** to send, **slide to the left** to throw it away. A short tap records hands-free, with a send button.
- The words are shown under each voice message, and it can be played again.
- A picture can be picked, pasted or dropped in.
- Pika copies the amount, the day and time, who was paid, the UPI transaction ID and the Google transaction ID.
- The button at the top picks the **model**. On **Automatic** it follows the order from Pika's settings, and the next one takes over when one runs out.
- Every chat is kept, and can be renamed or deleted.

Pika saves by itself only when the person is on the list, the amount was said or stands on a finished receipt, and there is nothing like it from that day. There is always an **Undo**. For everything else there is a card with **Save**, **Change** and **No**: new people, changes, deleting, a payment that is pending or failed, or an amount it isn't sure about.

Other things to say: "How much is left for the dentist?", "Did I pay June's rent?", "I paid 500 in cash yesterday", "Rent is 13,000 from July".

### "You haven't paid June's rent"

Open the payee and press June. It shows which payments paid for it, on which day and with which transaction ID. **Copy the proof** makes a text of it to send, and the screenshot is kept beside the payment.

A payment goes to the **oldest month that is still open**, unless its month was chosen. So rent paid on 2 July pays for June while June is open. More than a month's rent goes on to the next month. When the rent changes, earlier months keep their old price.

The whole history can be saved as a CSV file, for a spreadsheet.

---

## Free, and its limits

Looked up on 1 January 2027. Free plans change, so look again when something stops working.

| Service | Hears | Sees | Good to know |
| --- | --- | --- | --- |
| Gemini | Yes | `gemini-3.1-flash-lite` | On the free plan, Google may use what is sent to improve its products. The chat says so |
| Groq | Whisper, 100 a day | `qwen/qwen3.8-27b`, 100 a day | 10 a minute |
| OpenRouter | No | `openrouter/free` | Picks a free model that can see |
| OpenAI, Anthropic | OpenAI | The chosen model | Paid, with your own key. Never asked unless it was turned on or picked |

A voice message can be 110 seconds long. Pictures are made smaller in the browser, which also takes out where a photo was taken.

---

## The API, for another app

Only admins can make keys and see **Admin → API**. It lists every address with its fields and examples, and has two files to send to a developer: a guide (`.md`) and OpenAPI (`.json`, for Postman and others).

1. **Admin → API → New key.** Choose a name, whether it may only read, and how long it works. The key is shown once.
2. Send the key and the guide to the other developer, in private and not in the same message.
3. Their **server** calls `https://your-site/api/v1/money/…` with `Authorization: Bearer cwk_…`.

| Address | What it does |
| --- | --- |
| `GET /me` | Whose key it is, the currency, and the day |
| `GET, POST /payees`, `GET, PATCH /payees/{id}` | The list of who is paid |
| `GET, POST /payments`, `GET, PATCH, DELETE /payments/{id}` | The payments |

What the other app has to do:

- **Send an `external_id`**, its own number of the payment. Sending the same again gives back the payment that is there, with `created: false`.
- **Ask every few minutes** with the last `next_cursor` and `include_deleted=true`. It gets everything that changed since, whether it came from you, from Pika or from an app.
- **Skip what it sent itself**, by looking at `external_id`.
- **Ask again for the last day, once a day**, with `updated_since`. Two changes in the same moment can swap their order, and this catches the one that was passed over.
- **Wait** when it gets a 429, for as long as `Retry-After` says. 60 requests a minute are allowed.

A key reaches all payments of the admin who made it, and nobody else's. It doesn't reach screenshots, voice messages or chats. It stops at once when it is revoked, or when its owner isn't an admin any more.

It can't be called from a web page, because everyone who opens that page could read the key.

---

## What is kept where

| Where | What |
| --- | --- |
| The person's own Postgres, schema `clock_work` | `money_payees`, `money_payments`, `money_files` (screenshots and voice messages), `money_chats`, `money_messages` |
| The app's MongoDB | Which database is theirs, the currency and time zone, and for admins the SHA-256 of each API key with its name and use |
| The browser | Which model was picked for the chat |

Something that is deleted can be brought back with **Undo**, and is told to other apps as deleted, for 30 days. Then it is gone.

What each AI gets: the one that hears gets the sound, the one that sees gets only the picture, and the one that answers gets the words, what was read, and the part of the list that it needs. Error reports to Sentry have nothing from these pages in them.

---

## How it is built

- **Amounts are whole numbers** in the smallest unit (paise), so nothing is ever rounded. The number of digits comes from the currency.
- **An AI never adds up.** It is told the sums that `lib/summary.ts` worked out, the same as the charts show and the API gives.
- **The picture is read apart from the talk.** The AI that answers can only point at a receipt. It can't change what stands on it.
- **Unique indexes** on the UPI ID, the Google ID and the other app's number make sure that a transfer is there once, also when two try at the same moment.
- **Everything of one message is saved together** or not at all: the payment, the picture, the sound and the answer.
- **The database is closed while an AI thinks**, as free ones allow few connections.

| Where | What |
| --- | --- |
| `features/money/lib` | The rules, without a browser or a server: months, sums, receipts, what an answer may do |
| `features/money/server` | The tables, one turn of the chat, and the page's requests |
| `features/money/api` | The list of addresses (`endpoints.ts`), the keys, and the door (`route.ts`). The documentation is made from that list |
| `features/money/client`, `components`, `hooks` | Recording, pictures, and the pages |
| `features/pika/lib/topics/money.ts` | What Pika's own panel understands about it |
| `features/docs/components/visual/money-guide.tsx` | The visual guide |

Run `npm run test:money` after a change. A change to how it works belongs in this file and in the visual guide as well.

### A new address in the API

Add it to `ENDPOINTS` in `api/endpoints.ts`, and answer it in `api/core.ts`. Its page, the guide and the OpenAPI file follow by themselves. Never change what an address in `v1` already gives: add a field, or start a `v2`.

---

## What it can't do

- It isn't connected to a bank, and it never pays anyone. It only knows what it is told.
- A screenshot can be edited. The transaction ID can be looked up at the bank, the picture alone proves little.
- An AI can misread a digit. A UPI ID without 12 digits is pointed out, one wrong digit isn't.
- A list has one currency. Nothing is converted.
- The other app learns about a payment when it asks, not at the same moment.
- The page reads the last 5,000 payments.
