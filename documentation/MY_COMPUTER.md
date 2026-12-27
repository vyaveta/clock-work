# Your computers: who runs the browser searches

> The same program also runs the [live browser](./PIKA_BROWSER.md) of the **Browser** page, for its owner only.

The [Job search](./JOB_SCRAPER.md) step reads four job boards (Internshala, Shine, Indeed and Naukri) with a real browser. It opens that browser on the computer of **the person whose search it is**. Their memory, processor and internet connection do the work, and nobody else's.

```text
Anna's workflow ──> Clock Work on Vercel ──> Anna's computer ──> job boards
Ben's workflow  ──> Clock Work on Vercel ──> Ben's computer  ──> job boards
Cara's workflow ──> Clock Work on Vercel ──> none connected: those boards are left out
```

That goes for whoever runs the site too. Your laptop does your own searches, and nobody else's can reach it: there is nothing to fall back to and no setting for it.

| Who | Where their browser searches run |
| --- | --- |
| **You, who run the site** | On your computer, and only your own searches |
| **Someone who connected a computer** | On their computer, and only their own searches |
| **Someone who didn't** | Nowhere. The four boards are left out. LinkedIn, Remotive, Remote OK and Jobicy need no browser, so the app still searches them |
| **Someone whose computer is off** | Nowhere until it is back. See [When a computer is off](#when-a-computer-is-off) |

It costs nothing: no paid service, no server, and nothing to add to `.env`.

**In this guide:** [turning it on for your site](#turn-it-on-for-your-site) · [connecting a computer](#connect-a-computer) · [what it takes from a computer](#what-it-takes-from-a-computer) · [when a computer is off](#when-a-computer-is-off) · [how it works](#how-it-works) · [safety](#safety) · [speed, before and after](#speed-before-and-after) · [limits](#limits) · [when something goes wrong](#when-something-goes-wrong) · [removing it](#remove-it-from-a-computer) · [for developers](#for-developers)

## Turn it on for your site

Whoever runs the site does this once.

1. **Update the database.** Migration `20261225160000_my_computer` adds two tables and changes nothing that is there.

   ```powershell
   npx prisma migrate deploy
   ```

2. **Deploy.** `npm run build` now also packs the program that people install, and the site gives it out itself. Vercel runs that command by default. If you set a **Build Command** of your own there, it has to run `npm run build`, or `npm run computer:build` before `next build`.

3. **Clear away the old way.** Before this, one computer did the searches of every user: the one running `npm run scraper`. That command is gone. Stop it if it still runs somewhere, and delete `.env.scraper`: no computer needs your Inngest signing key any more. If your Inngest dashboard lists an app called `clockwork-scraper`, you can archive it.

4. **[Connect your own computer](#connect-a-computer)**, like everyone else.

Steps 1 and 2 can be done in either order. Until both are done, those boards are left out, **Settings** says what is missing, and everything else works. There are no new background functions, so Inngest doesn't have to sync the app again.

## Connect a computer

Once for each computer:

1. In Clock Work, open **Settings → Your computers** and press **Connect my computer**.
2. If that computer doesn't have [Node.js](https://nodejs.org/en/download), install it. It is free, and version 22 or newer works.
3. Open **PowerShell** (Windows) or **Terminal** (Mac, Linux), paste the command from the page and press Enter.
4. The first time, it downloads Chromium, the browser it searches with. That is about 320 MB.
5. When the window says **Ready**, the page does too. Leave the window open.

The window says in plain words what the computer is doing:

```text
20:20  This computer is now connected to the Clock Work account of Anna Apple.
20:20  Ready. Your job searches from https://clock-work.example.com now run on this computer, and so does its live browser.
20:20  Leave this window open. To stop, press Ctrl+C.
20:21  Searching Shine, Internshala for "React developer" in Bangalore
20:21  Done in 15 s. Shine: 22, Internshala: 60
```

> **Only use a command you copied from your own Settings page.** The code in it says whose searches the computer does. With a code that someone sent you, your computer would work for them.

| To | Do this |
| --- | --- |
| **Stop it** | Press `Ctrl+C`. It finishes the search it is doing first. Press `Ctrl+C` again, or close the window, to stop right away |
| **Start it again** | Run the command under **Settings → Your computers → Start it again**. The computer stays connected, so there is no new code |
| **See whether it answers** | Press **Check** next to the computer |
| **Update it** | Settings and the window both say when there is a newer version, with the command for it. Nothing updates by itself |
| **Disconnect it** | Press **Disconnect** next to the computer. It stops at once and gets no more searches |
| **Use several** | Connect up to 5. Whichever is on and asks first does the search |
| **Use it with two Clock Works** (the site and a copy on your computer, say) | Connect it to each. Each has a window of its own |

It doesn't start with the computer, and it doesn't keep the computer awake. A computer that is asleep counts as off.

Pika explains the steps too: ask "How do I connect my computer?"

## What it takes from a computer

Measured on 25 December 2026 on Windows 11, searching Shine and Internshala at the same time:

| | Memory | How long |
| --- | --- | --- |
| Waiting for a search | About 100 MB | All the while the window is open. No browser is open, and it uses next to no processor time |
| Searching | Up to about 850 MB | 15 to 25 seconds |
| Just after a search | About 225 MB | 2 minutes, in case another search follows. Then the browser closes itself |
| Window closed | None | The browser is gone within a second, even if the program was killed |

- **Disk:** about 690 MB for Chromium and 17 MB for the program.
- **Internet:** the job boards' pages, without their pictures, video and fonts.
- **Saving full job descriptions** opens each new listing's page as well, one after another. 38 pages took 56 seconds.
- **Your own browser is left alone.** It is a separate Chromium without a window. It can't see your tabs, your sign-ins or your files.

## When a computer is off

"Off" means that the program isn't running, the computer is asleep, or it has no internet. The app finds out in about 8 seconds, even when the computer lost power without a word. (For one that [only asks every 45 seconds](#how-it-hears-of-a-search-at-once) it can take over a minute.)

| What happens | A run from the **Run** button | A run that a trigger started (a schedule, a webhook and so on) |
| --- | --- | --- |
| No computer is connected | Goes on at once without those boards | The same: there is nothing to wait for |
| It is off | Goes on without those boards and says why | **Waits up to 12 hours**, and searches when the computer is back |
| It is stopped with `Ctrl+C` during the search | The search is finished first | The same |
| The window is closed during the search | Goes on at once without those boards | The search goes back in line, and runs when the computer is back |
| It loses power or internet during the search | Waits for it to come back, at most 21 minutes | The search goes back in line when the computer is back, within the 12 hours |

LinkedIn and the remote boards are searched in every case.

**Choosing.** The Job search step has **If your computer is off**: **Wait for it** (the default) or **Skip those boards**.

**Being told.** When a run that a trigger started waits, or goes on without the computer, its owner gets a notification, and a push if **Your computer is off** has Push on in **Settings → Notifications**. With **Text me too** on, the step also sends a text through the owner's Twilio account: at most one for each run, and none while that workflow's last notification is unread.

**After the wait.** If the workflow was deleted meanwhile, or its owner was banned, the run stops there. If the computer never came back, the run goes on, and the result says that it *did not come back in time*. When a schedule runs more often than the computer is on, several runs wait, and they all search once it is back.

The result of the step names the computer in `{{jobSearch.computer}}`, and `{{jobSearch.sourceErrors}}` says why a board was left out.

## How it works

### The path of a search

1. The run puts the search **in line** in the database, under the id of the workflow's owner.
2. The app sends that person's computers a message: "there is something to do". It doesn't say what.
3. The program asks the app for work, with its own key. The app looks up whose computer that key belongs to, and gives it **that person's** waiting searches.
4. The program searches with its browser, and sends back what it found.
5. The app checks what came back, saves it and wakes the run. The run was asleep in the meantime, so waiting uses no server time.

**The computer always asks. Nothing connects to it from outside.** Only the [live browser](./PIKA_BROWSER.md#how-it-works) listens, and only to this same computer. So no port has to be opened, and nothing has to be changed in a router or firewall.

### How it hears of a search at once

The program keeps one connection open to Inngest Realtime, which came with the app already. In the measurements below, a search reached the computer 0.05 seconds after the run asked for it.

Messages can get lost, so nothing depends on them:

- Every 5 minutes the program asks for work by itself as well. With the same request it asks for a message back. If none comes within 15 seconds, it gives that connection up and opens a new one.
- Where no connection is possible (a strict company network, or when [30 computers](#limits) are listening already) it asks every 45 seconds instead. Searches then start up to 45 seconds later.
- It notices when the computer wakes up from sleep, and asks at once.
- When the app can't be reached, it tries again after 2 seconds, then 4, 8 and so on, up to every 5 minutes.

### If something goes wrong half-way

- An answer from the app that got lost: the search is given out again.
- A search that was started 3 times and never finished: it is given up on, and the run says so.
- A computer that goes silent during a search: after 10 minutes, another of the same person's computers may take it.
- A result that didn't get through: the program sends it again, up to 10 times.
- The program started twice on one computer: the latest start counts, and the earlier one stops.

### What is kept, and where

| Where | What | For how long |
| --- | --- | --- |
| The app's database, `computer` | The computer's name, system and program version, when it was last on, and a fingerprint (SHA-256) of its key | Until it is disconnected |
| The app's database, `computer_task` | What to search for, and what was found | Cleared 6 hours after it is done, and after 48 hours in any case, when the next search is put in line |
| The computer, `.clock-work` in the home folder | The address of the app, and the computer's key | Until it is disconnected |
| The computer, Playwright's folder | Chromium | Until you [delete it](#remove-it-from-a-computer) |

The browser keeps nothing: every search starts without cookies or history.

## Safety

| Question | Answer |
| --- | --- |
| **Can someone else's search reach my computer?** | No. The app decides by the computer's key whose searches it gets, and every look into the line is limited to that person. Nothing in a request can name somebody else |
| **Can someone else see or change what my computer found?** | No. Only the computer that was given a search can answer it, and the answer only goes to that run |
| **Can the site make my computer do other things?** | A workflow can ask it for two things: to search those four boards, and to read their listing pages. It refuses anything else itself, and the browser for that only visits those boards' own pages. The [live browser](./PIKA_BROWSER.md#safety) opens other websites, but only from the **Browser** page, on this same computer, in your account. A new version never installs itself |
| **Could a harmful website break out of that browser?** | Chromium's sandbox is on, which is made to stop that, as in Chrome itself. On a Linux system that doesn't allow the sandbox, the program says so and doesn't start |
| **What if someone gets hold of the key on my computer?** | They would be sent your job searches, and could answer them with made-up listings. They can't get into your account, workflows or credentials. **Disconnect** makes the key useless at once |
| **What about the code?** | 12 letters, good once and for 15 minutes. A new one replaces the one before. The app keeps only its fingerprint |
| **What do the job boards see?** | Your computer's internet address, as when you open them yourself, and a browser that says it is automated. See [the browser's settings](./JOB_SCRAPER.md#browser-settings) |
| **Is what a computer sends trusted?** | No. The app checks its shape and size, accepts only `https` links, and cuts long texts |
| **A banned account?** | Its computers are refused, and its runs stop |

You do run a program that comes from the site, as with anything you install, so connect your computer only to a site you trust. The program isn't scrambled: anyone can open the package and read it.

The key is only ever sent to the address it was made for, and only over `https` (or to `localhost` while developing).

**Copies of the app are kept apart.** The deployed site, a preview deployment and a copy on your computer may share a database, but each only gives work to computers that were connected to it.

## Speed, before and after

The same searches were timed on one computer on 25 December 2026, once the old way (one shared worker) and once this way:

| | Before | Now |
| --- | --- | --- |
| A pretend search that takes exactly 1 second (8 runs each, middle value) | 2.10 s | 1.52 s |
| So sending a search there and back takes | 1.1 s | 0.5 s |
| A real search of Shine and Internshala (2 runs each) | 16.4 and 16.8 s | 15.9 and 17.9 s |

- **A real search takes about as long as before**, because nearly all of that time is the job boards themselves.
- **Several people at once no longer wait for each other.** Before, one computer opened at most 3 boards at a time, for everyone together. Now that goes for each person's own computer.
- **The pages of the app are as fast as before.** No browser ever ran there.
- How long a search takes now also depends on the person's own computer and internet.

Both were measured with Inngest's local server and a database in memory. On the deployed site every message also travels over the internet, so both ways take longer there. That was not measured.

## Limits

| What | Limit |
| --- | --- |
| Computers for each person | 5 |
| Tasks a computer does at the same time | 2 (a task is one search, or one round of reading job pages) |
| Boards open at the same time, on each computer | 3 |
| Time for one board | 2 minutes |
| Time for one task | 10 minutes |
| Job pages read in a run | 60 |
| Largest result | 4 MB (Vercel lets 4.5 MB through) |
| How long a run that a trigger started waits | 12 hours |
| Computers that hear of searches at once | 30 at a time. Any more ask every 45 seconds |

### The free plans

As of December 2026:

| Free plan | What a computer uses of it | Room for |
| --- | --- | --- |
| [Vercel Hobby](https://vercel.com/docs/limits): 1,000,000 function calls a month | 1 call every 5 minutes: about 8,640 a month if it is never turned off. One that has to ask every 45 seconds: about 57,600 | About 115 computers that are always on, or 345 that are on for 8 hours a day, if nothing else used the site |
| [Inngest](https://www.inngest.com/pricing): 50 open connections | 1 for each computer that is on. No more than 30 are used for this, because the editor needs some to show runs live | 30 computers at a time, and more that ask every 45 seconds |
| Inngest: 50,000 executions a month | 3 for a search, and 3 more when job pages are read | Waiting costs nothing. The old way used up to 60 for one full wait |

On a larger Inngest plan, raise `MAX_LISTENERS` in `features/computers/server/computers.ts`.

## When something goes wrong

| What you see | What it means, and what to do |
| --- | --- |
| *… is searched on your own computer, and none is connected* | Connect one in **Settings → Your computers**. The workflow's owner has to do it, on their own account |
| *… was not searched: your computer is off* | Start the program again, then run the workflow again |
| *… your computer did not finish in time* | It took the search and went silent, usually because it fell asleep. Keep it awake while it searches |
| *This code is wrong, was used before, or is older than 15 minutes* | Press **Connect my computer** again and copy the new command |
| *This computer is not connected to an account any more* | It was disconnected in Settings. Connect it again |
| *It was started again in another window, so this one stops* | Use the other window. Only one at a time is needed |
| *Can't reach Clock Work (…). Trying again until it works* | No internet, or the site is down. It carries on by itself, and says *Connected again* |
| *… is too old, or too new, for this site* | Copy the current command from **Settings → Your computers** |
| *npx.cmd is not recognized* | Node.js isn't installed, or the window was open before it was. Install it and open a new window |
| *Clock Work needs Node.js 22 or newer* | Install the current version of Node.js |
| `EALLOWREMOTE` | A part of the command is missing. Copy all of it |
| *Terminate batch job (Y/N)?* after `Ctrl+C` | Windows asks this after any `.cmd` command. The program has already been told to stop. Once it says *Stopped*, close the window |
| *Chromium could not be downloaded* | Check the internet connection and start it again |
| On Linux: *error while loading shared libraries* | Chromium needs some system packages: `npx playwright install-deps chromium` |
| **Check** says it hasn't answered yet | Messages don't reach that computer at once, so it asks every 45 seconds. Look again in a minute |
| Settings: *The app's database has to be updated for this first* | Run `npx prisma migrate deploy` |
| *This site was put online without the program* | The site was built without `npm run build`. See [Turn it on for your site](#turn-it-on-for-your-site), step 2 |

To see everything the program does, add `--verbose` to the command.

A preview deployment that Vercel protects with a sign-in can't be used with it, because the program can't sign in there.

## Remove it from a computer

1. Press **Disconnect** in **Settings → Your computers**, and close the window.
2. Delete the folder `.clock-work` in your home folder.
3. Delete Chromium, unless something else on the computer uses Playwright:

   | System | Folder |
   | --- | --- |
   | Windows | `%LOCALAPPDATA%\ms-playwright` |
   | macOS | `~/Library/Caches/ms-playwright` |
   | Linux | `~/.cache/ms-playwright` |

The program itself is in npm's cache, in the folder `_npx`. Node.js can stay, or go like any other program.

---

## For developers

### While developing

`npm run dev:all` starts the app, Inngest and the program together. The first time, the program asks for a code: get one at [localhost:3000/settings/computers](http://localhost:3000/settings/computers) under **Your computers**. On its own:

```powershell
npm run computer connect <CODE>
npm run computer
```

This runs the program from the project's folder, connected to the copy of the app on your computer. It is separate from your deployed site: to have your searches there done as well, connect to that site too, with the command from its own Settings page.

`npm run computer:build` packs the program into `public/computer/`, as `npm run build` does. You only need it to try the packed one. The folder is not in git.

### Where things are

| File | What it is for |
| --- | --- |
| `worker/main.ts` | The program: its commands, connecting, downloading Chromium, stopping |
| `worker/serve.ts` | Staying available: asking for work, the open connection, sending results |
| `worker/tasks.ts` | The two things a workflow can ask it for |
| `worker/live/` | The live browser, described in [its own guide](./PIKA_BROWSER.md#where-things-are) |
| `worker/browser.ts` | The browser and its rules, described in [the Job Scraper guide](./JOB_SCRAPER.md#browser-settings) |
| `worker/app.ts`, `settings.ts`, `log.ts` | Talking to the app, what the computer remembers, what the window says |
| `worker/build.mjs`, `next.config.ts` | Packing the program, and giving it out under `/computer/<version>.tgz` |
| `features/computers/protocol.ts` | What the app and the program say to each other, and most of the limits. Both use this file |
| `features/computers/command.ts` | The commands that Settings shows |
| `features/computers/server/computers.ts` | Connecting and disconnecting, keys, who is on |
| `features/computers/server/tasks.ts` | The line: who is given what |
| `features/computers/server/run.ts` | The run's side: asking, waiting, reading the result |
| `features/computers/server/api.ts`, `app/api/computer/[action]/route.ts` | What the program calls |
| `features/computers/server/live.ts`, `inngest/channels/computer.ts` | Messages through Inngest Realtime |
| `features/computers/server/place.ts` | Which copy of the app this is |
| `features/computers/server/routers.ts`, `hooks/`, `components/` | **Your computers** in Settings, and the note in the Job search step |
| `features/executions/components/job-scraper/own-computer.ts`, `alerts.ts` | What the Job search step does with all this |

### What the program calls

Every call is a `POST` to `/api/computer/<action>`, and every one but `link` carries the computer's key.

| Action | What it does |
| --- | --- |
| `link` | Trades a code for a key |
| `next` | Says that the computer is on and what it is working on, and gets new tasks |
| `socket` | Gets the address to listen at. The token in it opens this computer's own channel only, and has to be used within a minute |
| `finish` | Hands in a result, or says why there is none |
| `stop` | Says goodbye. What it was working on goes back in line |
| `unlink` | Disconnects this computer |
| `viewer` | Asks whether someone who wants to see the live browser is this computer's owner |

These answers end the program: 401 (not connected any more), 403 (banned), 409 (started again elsewhere) and 426 (too old or too new). After 410 it drops a result that nobody waits for any more. It tries again after 404, 408, 425, 429 and anything from 500 up.

### Changing it

- **A new kind of task:** add its shapes to `TASKS` in `protocol.ts` and what it does to `worker/tasks.ts`, then call `runOnComputer` from the step. A program that doesn't know it yet answers that it has to be updated.
- **Something that older programs can't deal with**, such as one more job board that needs a browser: raise `CONTRACT` in `protocol.ts`. Older programs then stop, and say where to get the current one.
- **The version** is made from what is in the program. There is no number to raise.
- **After an update of `playwright-core`**, the program downloads the Chromium that belongs to it when it is next started: about 320 MB again, for everyone.

### Tests

```powershell
npm run test:computers
npm run test:scraper
```

The first runs 56 tests with a real Postgres in memory, and touches no real database or service. The most important group is called *one person's work never reaches another person's computer*. It tries to get at someone else's tasks, answers, computers and messages in every way the program could. The second needs Chromium, and uses made-up pages only.

### Why it is built this way

- **Why does something have to be installed?** A website can't start a browser on a visitor's computer. Browsers don't allow it.
- **Why doesn't the program connect to Inngest as the old worker did?** That needed the site's signing key, which opens everything the site does in Inngest. It can't be given to users.
- **Why is there no fallback to the site owner's computer?** Because then other people's searches would run there after all.
- **Why does the program come from the site, and not from npm?** The two always fit together, and there is nothing to publish.

### What was tried, and what wasn't

On 25 December 2026, on one Windows 11 computer, with a production build, Inngest's local server and databases in memory: connecting with the exact command from Settings, two accounts searching at the same moment, a run waiting for a computer that was off, `Ctrl+C` once and twice, closing the window, killing the program, updating to a newer version, **Check** and **Disconnect**.

Not tried yet: macOS, Linux, and the deployed site with Vercel and Inngest Cloud.
