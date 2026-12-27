# Pika

**Pika** is the assistant built into Clock Work. Type or say what you want, and it does it on the page in front of you. It can use every page of the app the way you do: open it, press its buttons, fill in its forms, change its settings. It also builds workflows, starts learning plans, turns what is going on in your life into quests, talks with you in the language you learn, explains your PDFs and Word files, looks things up and plays music.

It works for everyone with no key and at no cost. An AI, better voices and live conversations are optional, and run only on each person's own keys, saved under **Credentials**. There is nothing to add to `.env`.

## Set up once

```
npx prisma migrate deploy
```

Then restart the app. This adds two tables and two kinds of credential (ElevenLabs and Google Text-to-Speech). Until then Pika still works, but its settings and those two keys can't be saved, and its settings page says so. The same command also sets up [files](./FILE_CHATS.md).

---

## Using it

- **Open it** with **Ctrl K** (⌘ K on a Mac) or **Pika** in the top bar. It stays open while you move between pages.
- **Talk** by pressing the orb, or Ctrl K again. Pause and it answers. The microphone is never on until you press it. After you have spoken, Pika listens again by itself when it asks you something, and after every answer with **Hands-free** on, until you say nothing.
- **Esc** stops whatever it is doing, and closes it when it is doing nothing. **↑** in an empty field brings back your last message.
- **^** makes it small, so it can sit beside a canvas.

| Say, for example | What happens |
| --- | --- |
| "Find a football shirt under ₹1,000 on decathlon.in", "Compare yoga mats on amazon.in and decathlon.in" | Searches the shops while you watch, and [shows what fits](./PIKA_BROWSER.md#whole-tasks-find-something-to-buy) with links |
| "Open decathlon.in and search for football shirts", "Open the cheapest one", "Click Add to cart" | Uses [websites](#using-websites) in a live browser while you watch |
| "Create a workflow called Daily jobs with a schedule, job search and Gmail" | Shows the steps, and makes it once you say yes |
| "Every weekday at 9 get the news, summarize it and send it to Slack" | The same, from a description. On a workflow that is still empty, the steps go straight onto it |
| "Add a 10 minute delay, then Gmail", "Connect the delay to Gmail" | Changes the open canvas. Nothing is saved until you save |
| "Save this workflow", "Run it", "Rename it to Invoices" | Asks first |
| "Press New folder and call it Logos", "Type Weekly news in the title", "Sort by name", "Turn off the minimap" | Does it on the page that is open. See [using a page](#using-any-page) |
| "Open the Delay settings, set the unit to hours and save" | The same, inside a step |
| "Only select LinkedIn and untick the other job boards", "Tick Shine and Naukri" | Ticks and unticks several at once |
| "Open the console", "Hide the sidebar", "Close this" | Opens or closes that part. If it already is, it says so |
| "What can I press?", "Read this page to me" | Tells you what is on the page, or what it says |
| "Tell everyone on What's new that dark mode is here" (admins) | Opens the page. An AI also writes the message, and asks before it is sent |
| "Start learning Python, 5 hours a week, by June" | Opens the new-plan form, filled in. You press the button that builds it |
| "Teach me Mandarin", "Let's talk in Spanish", "Quiz me on my French words" | Opens the [language](./LANGUAGES.md), at the right place |
| "Open credentials", "Find my invoice workflows", "Add my Gemini key" | Goes there |
| "How many runs do I have left?", "What should I study next?" | Looks it up |
| "Explain my lease PDF", "What does my lease say about the deposit?" | Reads the [files you gave it](./FILE_CHATS.md), and says which page it is on |
| "Help me plan my semester", "I need to renew my passport by March", "Remind me to call the bank tomorrow at 10" | Talks it through in [Life Quests](./LIFE_QUESTS.md), or adds the quest once you say yes |
| "What's on my list today?", "I finished the eye test" | Reads it to you, or ticks it off once you say yes |
| "Draw a diagram of my code", "How do codebases work?" | Opens [Codebases](./CODEBASES.md), or shows how it works |
| "How do I make a free database?", "How do I connect an AI?" | Shows the steps, with a button to where they end |
| "Play lo-fi", "Volume 30", "Dark mode", "Mute yourself" | Does it |

**It always asks before** it saves, sends, runs or renames something, or makes a new workflow with steps in it. **It can't delete anything**, and it never asks for a key: "add my Gemini key" opens the form for it. If the open workflow has unsaved changes, it asks whether to save them before it leaves.

A conversation lasts until you reload the page or press **Start over**. It isn't saved.

### Using any page

Say it by what is on the page: "press Send", "type Hello in the title", "choose Pro", "turn on Snap to grid", "scroll down", "close this". Several things at once work too: "type Hello in the title and press Send". **With an AI** you say what you want done, and it finds its own way through the pages: it looks at what is on the screen, does the next thing, and looks again.

| What | Pika |
| --- | --- |
| Opening, searching, sorting, filling in a form, switching tabs | Does it |
| Saving, sending, publishing, inviting, approving, running | Marks the button, and asks first. Where the app asks "Are you sure?", you get that question |
| Deleting, removing, disconnecting, clearing | Never. It marks the button, so you can press it |
| Paying, signing in, passwords and keys, picking a file | Leaves it to you, and shows you where it is |

When there are more things with the same name, it asks which one you mean. When something isn't there, it says what is. A page that is still loading is waited for.

### Using websites

Only for admins for now. "Open decathlon.in" opens it on the **Browser** page, in a separate browser on your own computer. You see Pika's cursor go to each thing before it presses it. The rules are stricter than in the app, because anyone can have made a website. Everything about it is in [the live browser](./PIKA_BROWSER.md#let-pika-do-it).

Under **Talking with Pika** on its settings page you choose when it answers aloud (when you talk, always or never), hands-free, the language and the speed.

---

## Three ways to use it

Choose one on **Pika's settings** page (`/pika`, or the sliders icon in the panel). Each builds on the one before, and falls back to it.

| | What it understands | What it needs |
| --- | --- | --- |
| **Built in** | The commands above, in many phrasings and with typos. English only | Nothing |
| **With your AI** | Anything, in any language. The built-in commands are tried first, so most requests use none of your allowance | A key for Gemini, Groq, OpenRouter, NVIDIA or Cloudflare (free tiers), or OpenAI or Anthropic (paid) |
| **Live conversation** | You talk as you would with a person, and can interrupt | A Gemini key |

What the built-in commands can't make sense of is listed at the bottom of the settings page. The list stays on that device.

---

## Services, and what is free

There is a list each for thinking, listening and speaking. **Pika uses the first one that works.** Drag to change the order, and choose a key, model and voice for each. **Hear it**, **Try it** and **Say hello** test one on the spot. If you have keys that aren't used yet, **Set it up for me** puts them in a good order.

| Service | Does | Free allowance | Good to know |
| --- | --- | --- | --- |
| This browser | Listens, speaks | No limit | Firefox can speak but not listen |
| Kokoro | Speaks | No limit | English only. Runs on your device after one 95 MB download |
| Gemini | Thinks, listens, speaks, live | A number of requests a day. Live allows only a few conversations | Free while billing is off in the key's Google project |
| Groq | Thinks, listens, speaks | About 100 recordings and 100 short replies a day | Its voice is English only, and its terms may have to be accepted once in Groq's console |
| ElevenLabs | Listens, speaks | 10,000 credits a month: about 20,000 characters with the quicker voice | Listening and speaking share the credits. A free plan can only use the voices in your own account |
| Google Text-to-Speech | Speaks | 1 million characters a month, or 4 million with WaveNet and Standard voices | **Needs a billing account, and charges past that.** Pika stops at 90%, but it can only count what it speaks itself |

These were the services' own numbers in December 2026. They change them, so check their pricing pages.

Google Text-to-Speech, OpenAI and Anthropic can cost money, so **Set it up for me** never turns them on.

### When one runs out

The next one in the list takes over in the middle of the request, and Pika says so. The one that failed rests:

| What happened | It rests |
| --- | --- |
| Its allowance is used up | Until the service says it is back, or an hour |
| Its key was refused, or a setting has to change | Until you change it, or a day |
| Too busy, or no answer | A minute |

An AI that is only busy, with no other one to take over, is asked again after a few seconds. A resting service shows when it is back. **Use it now** tries it again at once. A live conversation that runs out carries on one request at a time, through the lists. If every AI has run out, the built-in commands are left; if every voice has, Pika answers in writing.

---

## Keys

Press **Add the key** beside a service, or use **Credentials → Add credential**. The form shows where to get the key, and most keys are checked with their service when you save them (NVIDIA and Cloudflare have no free way to do that). A key added from Pika's settings is put to use as soon as it is saved.

- **ElevenLabs:** a key with limited permissions needs Text to Speech, Speech to Text and Voices (read).
- **Google Text-to-Speech:** turn on the **Cloud Text-to-Speech API** in a Google Cloud project, then make an API key there. If you restrict it, allow that API and add no website or IP restriction. A Gemini key from Google AI Studio is a different key.

When there are several keys for one service, the newest is used unless you pick another.

## Privacy

- **Keys stay on the server**, encrypted. Only a live conversation connects the browser to a service directly, with a token that works once and for half an hour.
- **An AI gets** the last few messages, the page you are on, the time, and the names of your workflows, learning plans and languages, and the open workflow's steps. When you ask about a file, also the parts of it that matter. Your quests go to it only when you talk about them in Life Quests. Never a key or a run's data. A password or a key that you type to Pika isn't passed on either.
- **To use a page, an AI is told what is on it:** the names of its buttons, fields and lists, and whether a field is filled in, not with what. The text of a page only after you say yes. It isn't told the names in lists of people, sent emails, runs and saved credentials, only how many there are. It learns one when you say it, or when you open a window about it.
- **On a website in the live browser, an AI is told** its address, its title, and the names and prices of what is on it. Only when an AI is needed: "scroll down", "click Add to cart" and "open the cheapest one" work without. The page's text goes to it only after you say yes, and what is typed in fields never does.
- **Your voice goes to the service that listens.** With **This browser** that is the browser's maker: Google, for Chrome. Kokoro speaks on your device and sends nothing.
- Google may use what is said on Gemini's free tier to improve its products.

---

## For developers

| Where | What |
| --- | --- |
| `features/pika/lib/commands.ts` | Everything Pika can do. The built-in commands, the AIs and live conversations all use this one list |
| `features/pika/lib/understand.ts`, `lib/topics/` | The built-in commands: from a sentence to a command |
| `features/pika/client/session.ts` | One conversation: hear, understand, ask, do, answer |
| `features/pika/client/runner.ts` | Carries a command out, the way the button for it does |
| `features/pika/client/page.ts` | Finds what is on a page, and presses, fills in and scrolls |
| `features/pika/client/hands.ts` | What is said about that, and what is asked first |
| `features/pika/client/site.ts`, `lib/site.ts`, `lib/topics/sites.ts` | The same for websites in the [live browser](./PIKA_BROWSER.md) |
| `features/pika/lib/caution.ts` | What Pika may press by itself, asks about, leaves to the person, or never does |
| `features/pika/lib/screen.ts` | Names for what is on a page: finding one by what people say, and what an AI is told |
| `features/pika/lib/chain.ts`, `client/{listen,speak}.ts` | Falling through to the next service |
| `features/pika/services.ts` | The services, their models, voices and limits |
| `features/pika/lib/guides.ts` | Setting things up step by step: a database, an AI, files, codebases, quests, your own computer |
| `features/documents/` | Files ([FILE_CHATS.md](./FILE_CHATS.md)) |
| `features/codebases/` | Codebases ([CODEBASES.md](./CODEBASES.md)) |
| `features/quests/` | Quests ([LIFE_QUESTS.md](./LIFE_QUESTS.md)) |
| `features/languages/` | Languages, and Pika's part in a conversation ([LANGUAGES.md](./LANGUAGES.md)) |
| `features/pika/server/`, `app/api/pika/` | Calls to the services, with the person's own key |
| `public/pika/` | The microphone reader and the Kokoro worker, which run outside the page |

Tables: `PikaSettings` (one row of settings for each account) and `PikaService` (what is resting, and Google's character count).

**To add a command:** add it to `lib/commands.ts` and `lib/examples.ts`, carry it out in `client/runner.ts`, word its question in `lib/describe.ts`, and add its phrasings to a file in `lib/topics/`. Set `asksFirst` if it changes saved data or starts something. AIs and live conversations pick it up by themselves.

**New pages need nothing.** Pika reads the buttons and fields as a screen reader does, so give each one a name: a label, or `aria-label` on a button with only an icon. What a page needs to say beyond that goes in `data-pika`, on a control or on anything around it. More than one goes too: `data-pika="private ask"`.

| `data-pika` | Means |
| --- | --- |
| `free` | Press it without asking, although its name sounds like it saves or sends |
| `ask` | Ask first, although its name doesn't sound like it |
| `theirs` | Only the person can do it |
| `never` | It takes something away |
| `private` | Names or details: an AI is only told how many there are |
| `secret` | A key or a password: never read, never filled in |
| `frame` | Around every page, so it isn't listed as part of this one |
| `hidden` | Pika doesn't see it |

A button that only opens a window gets `aria-haspopup="dialog"`, so Pika doesn't ask before it opens. One that opens and closes a part of the page gets `aria-expanded`, so Pika knows which of the two it would do. What is shown while something loads gets `aria-busy="true"`, or is made of `Skeleton`, so Pika waits for it.

**To add a service:** add it to `services.ts`, and the call to `server/think.ts`, `listen.ts` or `speak.ts`. A new kind of key also needs an entry in `features/credentials/credential-types.ts` and a migration.

**New steps on the canvas** are known to Pika as soon as they are in `components/layout/node-catalog.ts`. Other names people use for them go in `lib/names.ts`.

**To update Kokoro,** change the version and the fingerprint in `public/pika/kokoro-worker.js` together: a file that doesn't match is not run.

Tests: `npm run test:pika`.
