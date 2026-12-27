# Job Scraper: how it works

**Job search** collects new listings from job sites on every run and saves them to MongoDB or a Google Sheet. It is free: no paid APIs or scraping services.

Some sites are read with a real browser. A browser is too heavy to run inside the app on Vercel, so it runs on the computer of **the person whose search it is**, in a small program they connect once. Nobody's searches run on anyone else's computer. [Your computers](./MY_COMPUTER.md) explains how to connect one, what it takes from the computer, and how it works.

```text
someone's workflow on Vercel ──asks──> the program on their own computer ──> job sites
```

## Sources

As tried on 22 December 2026, searching for "Software Developer" in Bangalore with no date limit:

| Source | Searched by | How | Result |
| --- | --- | --- | --- |
| Internshala | your own computer (browser) | Jobs and internships, up to 3 pages of each | Works: 60 listings, the most one source gives (45 before) |
| Shine | your own computer (browser) | Up to 3 result pages | Works: 24 listings, the same links as before |
| Indeed | your own computer (browser) | The search page | **Blocked** (HTTP 403) |
| Naukri | your own computer (browser) | The search page | **Blocked** (HTTP 403) |
| LinkedIn | app | A plain request for the public search page, as before | Not tried: its `robots.txt` does not allow automated visits |
| Remotive, Remote OK, Jobicy | app | Their public JSON APIs, made for this | Work |

Indeed and Naukri refuse automated visits, from a browser as much as from a plain request. The step says so and carries on with the others. Their reading code is tested on made-up pages only.

Internshala has no address for "this job title in this city", so it is searched by title and the listings are filtered by city here. Remotive asks that its jobs link back to it and name it, and are not submitted to other job sites.

## Connecting your computer

**Settings → Your computers → Connect my computer** shows the one command to run. You do that once for each computer. [Your computers](./MY_COMPUTER.md) has the details:

- [Connecting, stopping and starting again](./MY_COMPUTER.md#connect-a-computer)
- [The memory, disk and internet it takes](./MY_COMPUTER.md#what-it-takes-from-a-computer)
- [What a run does when the computer is off](./MY_COMPUTER.md#when-a-computer-is-off), and how you are told
- [Running it while developing](./MY_COMPUTER.md#while-developing)

Without a connected computer the step still works. Internshala, Shine, Indeed and Naukri are left out, and the result says why.

## Browser settings

One setup for every search ([`worker/browser.ts`](../worker/browser.ts)), so what the browser says about itself always agrees:

| Setting | Value |
| --- | --- |
| Browser | Playwright's Chromium in its new headless mode (`channel: "chromium"`), the version that matches `playwright-core` |
| User agent | The browser's own with `ClockworkJobSearch/1.0` added. It names your computer's system and says `HeadlessChrome` |
| Language | `en-IN`, also sent as `Accept-Language` |
| Time zone | `Asia/Kolkata` |
| Window and screen | 1366 × 768 |
| Sandbox | On: Chromium keeps each website locked away from the computer. Playwright leaves it off unless it is asked for. The program doesn't run without it |
| Permissions | None granted |
| Service workers | Blocked, so every request follows the rules below |
| Not downloaded | Images, video, fonts, anything that isn't `https`, and addresses on your computer or network |

There is no stealth or anti-detection package, and nothing hides that the browser is automated. Those tools exist to get past a site's defences. A site that refuses is reported instead.

If you upgrade `playwright-core`, run the tests. The program and the tests need the Chromium that belongs to it: `npm run computer` downloads it when it is missing, and so does `npx playwright-core install chromium --no-shell`.

## Limits and failures

- The program reads a site's `robots.txt` before opening any page on it.
- On each computer: one browser, a separate context for each board, at most 3 boards open at once, and 1.5 seconds between pages of the same site.
- 30 seconds to load a page, 10 for its listings to show, 2 minutes for a whole board.
- Slow loads, network failures and server errors are tried 3 times, waiting 2 and then 4 seconds.
- A refusal is never tried again: HTTP 401, 403, 429 or 999, a `robots.txt` rule, a sign-in page or a verification page.
- One board failing does not stop the others. The step's summary says what each one gave, or why nothing.
- A crashed browser is started again. An idle one closes after 2 minutes.
- The program's window says in plain words what it is doing. With `--verbose` it also prints one line of JSON for each event.

## Descriptions, duplicates and deleted jobs

With **Save full job descriptions** on, your computer opens each new listing's page, one after another and at most 60 in a run, where `robots.txt` allows it. LinkedIn's does not. It stops after 8 minutes. What is left then, and any site that refuses or limits requests, waits for the next run.

Duplicates and deletion work as before. A job is known by its link, and the same title, company and city on two boards is kept once. A deleted job stays deleted, because its link is built the same way as before and saving never clears `deletedAt`.

In a Google Sheet, row 1 holds the column names and new jobs go right below the last job, starting in column A. Rows are inserted for them, so notes or leftover cells further down move down instead of being written over, and do not change where the jobs go. (Google's own `append` is not used: it writes after the last block of data it finds anywhere in the tab.)

## Changing or adding a source

Each source is one module in [`features/executions/components/job-scraper/boards/`](../features/executions/components/job-scraper/boards) with the same shape (`types.ts`): `initialize`, `searchJobs`, `extractJobs`, `normalizeJob`, `select` and `close`. A site's addresses and selectors live only there.

To add one, add its id to `JobSource` in `types.ts`, name it in `catalog.ts`, list it in `boards/app.ts` (no browser) or `boards/browser.ts`, and add it to the two lists in `dialog.tsx`. A browser source also needs its host names in `catalog.ts`, its id in `worker-contract.ts`, and `CONTRACT` raised in `features/computers/protocol.ts`: programs on people's computers that don't know the new source are then told to update.

Cheerio is still used to read LinkedIn's page and to turn description HTML into text, and outside job search by the RSS step, the Gmail trigger and the HR email finder.

## Tests

```powershell
npm run test:scraper
```

They need Chromium (`npx playwright-core install chromium --no-shell`) and use made-up pages only, so they never touch a job site.
