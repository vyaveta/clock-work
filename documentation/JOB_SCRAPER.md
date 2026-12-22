# Job Scraper: how it works

**Job search** collects new listings from job sites on every run and saves them to MongoDB or a Google Sheet. It is free: no paid APIs or scraping services.

Some sites are read with a real browser. A browser is too heavy to run inside the app on Vercel, so it runs in a small **worker** on your own computer. The app hands it the search through Inngest and gets the listings back. The worker is part of this project: it has no pages and no web address. In the Inngest dashboard it shows as a second app, `clockwork-scraper`.

```text
your app on Vercel ──asks──> Inngest ──> the worker on your computer ──> job sites
```

## Sources

As tried on 22 December 2026, searching for "Software Developer" in Bangalore with no date limit:

| Source | Searched by | How | Result |
| --- | --- | --- | --- |
| Internshala | worker (browser) | Jobs and internships, up to 3 pages of each | Works: 60 listings, the most one source gives (45 before) |
| Shine | worker (browser) | Up to 3 result pages | Works: 24 listings, the same links as before |
| Indeed | worker (browser) | The search page | **Blocked** (HTTP 403) |
| Naukri | worker (browser) | The search page | **Blocked** (HTTP 403) |
| LinkedIn | app | A plain request for the public search page, as before | Not tried: its `robots.txt` does not allow automated visits |
| Remotive, Remote OK, Jobicy | app | Their public JSON APIs, made for this | Work |

Indeed and Naukri refuse automated visits, from a browser as much as from a plain request. The step says so and carries on with the others. Their reading code is tested on made-up pages only.

Internshala has no address for "this job title in this city", so it is searched by title and the listings are filtered by city here. Remotive asks that its jobs link back to it and name it, and are not submitted to other job sites.

## Run the worker

Once, on the computer that will run it (Node.js 22.4 or newer):

```powershell
npm install
npm run scraper:install
```

`scraper:install` downloads Playwright's Chromium (about 320 MB).

**For the deployed app**, create `.env.scraper` in the project folder (git ignores it) with the signing key of the Inngest environment your Vercel app uses (Inngest dashboard → **Manage → Signing Key**). The worker reads this file only, not `.env`, and needs no other key.

```text
INNGEST_SIGNING_KEY=signkey-prod-...
```

Then start it and leave it running. `Ctrl+C` finishes what it is doing and stops.

```powershell
npm run scraper
```

**For local development**, `npm run dev:all` starts it with the app and Inngest. On its own:

```powershell
npm run scraper:dev
```

### When it is not running

The step finds out within a minute. What it does then depends on how the run was started. LinkedIn and the remote boards are searched either way.

**A run from the Run button** finishes at once, and each of the other sources says it *needs the job search worker, which is not running*.

**A run a trigger started** (a schedule, a webhook and so on) waits for the worker, unless the step is set to **Skip those boards**:

- It looks again every 10 minutes for an hour, then every half hour, until 12 hours after the run was asked for. It sleeps in between, so waiting uses no server time. A full wait adds about 60 steps to the run.
- When the worker answers, the run searches and carries on. If the workflow was deleted or its owner banned meanwhile, it stops there.
- If the worker does not come back, those sources say it *did not come back in time*, and the run carries on without them.
- A schedule that runs more often than the computer is off has several runs waiting, and they all search when it is back.

**Being told.** The workflow's owner gets a notification when a triggered run starts waiting or goes on without the worker, and a push if **Job search computer off** has Push on in **Settings → Notifications**. Admins, whose computer it is, get one too, at most once a day. With **Text me too** on, the step also sends a text through the owner's Twilio account: at most one a run, and none while that workflow's notification is unread. (With the notification switched off in the app there is nothing to read, so each such run sends one.)

Every user's browser searches go through your computer and your internet connection while the worker runs.

## Browser settings

One setup for every search ([`worker/browser.ts`](../worker/browser.ts)), so what the browser says about itself always agrees:

| Setting | Value |
| --- | --- |
| Browser | Playwright's Chromium in its new headless mode (`channel: "chromium"`), the version that matches `playwright-core` |
| User agent | The browser's own with `ClockworkJobSearch/1.0` added. It names your computer's system and says `HeadlessChrome` |
| Language | `en-IN`, also sent as `Accept-Language` |
| Time zone | `Asia/Kolkata` |
| Window and screen | 1366 × 768 |
| Permissions | None granted |
| Service workers | Blocked, so every request follows the rules below |
| Not downloaded | Images, video, fonts, anything that isn't `https`, and addresses on your computer or network |

There is no stealth or anti-detection package, and nothing hides that the browser is automated. Those tools exist to get past a site's defences. A site that refuses is reported instead.

If you upgrade `playwright-core`, run `npm run scraper:install` again and then the tests.

## Limits and failures

- The worker reads a site's `robots.txt` before opening any page on it.
- One browser, a separate context for each board, at most 3 boards open at once, and 1.5 seconds between pages of the same site.
- 30 seconds to load a page, 10 for its listings to show, 2 minutes for a whole board.
- Slow loads, network failures and server errors are tried 3 times, waiting 2 and then 4 seconds.
- A refusal is never tried again: HTTP 401, 403, 429 or 999, a `robots.txt` rule, a sign-in page or a verification page.
- One board failing does not stop the others. The step's summary says what each one gave, or why nothing.
- A crashed browser is started again. An idle one closes after 2 minutes.
- The worker prints one line of JSON for each event.

## Descriptions, duplicates and deleted jobs

With **Save full job descriptions** on, the worker opens each new listing's page, 10 at a time and at most 60 in a run, where `robots.txt` allows it. LinkedIn's does not. A site that refuses or limits requests is left until the next run.

Duplicates and deletion work as before. A job is known by its link, and the same title, company and city on two boards is kept once. A deleted job stays deleted, because its link is built the same way as before and saving never clears `deletedAt`.

In a Google Sheet, row 1 holds the column names and new jobs go right below the last job, starting in column A. Rows are inserted for them, so notes or leftover cells further down move down instead of being written over, and do not change where the jobs go. (Google's own `append` is not used: it writes after the last block of data it finds anywhere in the tab.)

## Changing or adding a source

Each source is one module in [`features/executions/components/job-scraper/boards/`](../features/executions/components/job-scraper/boards) with the same shape (`types.ts`): `initialize`, `searchJobs`, `extractJobs`, `normalizeJob`, `select` and `close`. A site's addresses and selectors live only there.

To add one, add its id to `JobSource` in `types.ts`, name it in `catalog.ts`, list it in `boards/app.ts` (no browser) or `boards/browser.ts`, and add it to the two lists in `dialog.tsx`. A browser source also needs its host names in `catalog.ts` and its id in `worker-contract.ts`.

Cheerio is still used to read LinkedIn's page and to turn description HTML into text, and outside job search by the RSS step, the Gmail trigger and the HR email finder.

## Tests

```powershell
npm run test:scraper
```

They need Chromium (`npm run scraper:install`) and use made-up pages only, so they never touch a job site.
