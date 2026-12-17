# Error screens and "Report this problem"

When a page, or a part of one, can't load or crashes, Clock Work shows **one standard error screen** instead of a blank space, a bare "Application error" page or a line of red text. It says what happened in plain words, offers **Try again**, and has a **Report this problem** button that sends the admins a bug report with everything needed to look into it already filled in. The same screen is used everywhere, so people see the same thing and developers don't write error markup again.

**Free:** reports are the existing Feedback system (no new service, nothing to pay or set up).

---

## For people

### What you see

A red-tinted panel with a heading that says what failed ("Your workflows could not be loaded"), a sentence about why, and buttons. The sentence and the buttons depend on the kind of trouble:

| What happened | What it says | Try again | Report this problem |
| --- | --- | --- | --- |
| Your device couldn't reach Clock Work | "Check your internet connection, then try again." | Yes | Yes |
| Something broke on our side | "Try again. If it keeps happening, report it so it can be fixed." and a **Reference** number | Yes | Yes |
| The page itself failed in your browser | The same sentence | Yes | Yes |
| Too many requests in a short time | "Wait a moment, then try again." | Yes | Yes |
| It doesn't exist (any more), or its owner made it private | "It may have been deleted, or its owner may have made it private." Profiles and public workflows say it in their own words ("This profile isn't available") and offer **Back to Explore** | No (trying again can't help) | Yes |
| You aren't allowed | "If you think this is a mistake, report it and an admin will look." | No | Yes |
| You have been signed out | "Sign in again to continue." and a **Sign in** button | No | No (a report can't be sent when signed out) |

The **Reference** is a short number that identifies the failure in the server's log. Quote it if you contact the person who runs Clock Work.

### Try again

- On a **section of a page** (a list, a panel, a dialog), it asks for what failed again.
- On a **whole page** it renders the page again, and asks again for anything that had failed, so it doesn't meet the same error straight away.
- If nothing else is in place to try again, it reloads the page.

### Report this problem

1. Press **Report this problem**. A short form opens.
2. Optionally write **what you were doing**. Nothing else is needed.
3. **What gets sent** shows the whole report, exactly as it will be sent, and **Copy** puts it on your clipboard, for example to paste into a chat.
4. Press **Send report**. It says **Thanks, it was sent**, the button turns into **Reported**, and **Open Feedback** takes you to the page where you can follow your reports.

Things to know:

- It is an ordinary **bug report** in the Feedback system, titled "Problem: <what the screen said>". Admins read it under **Admin → Feedback** and see **your name and email** with it, as with any report. You see it, and what happens to it, under **Feedback**.
- **You must be signed in** to send one. If your session ended, the form says so and links to **Sign in**.
- Reports from error screens share the Feedback limit of **10 reports in 24 hours**. When you reach it the form says so, in the Feedback system's own words.
- If the report couldn't be sent because your connection is down, the form says that and you can press **Send report** again.
- Screenshots can't be added here. If a picture helps, send a bug from the **Feedback** page.

### What a report holds, and what it never does

A report holds: the heading the screen showed, **the page's path** (for example `/people/…`), the time, the kind of error, its code, its **Reference**, the error's own message (see below), your browser's name, and what you wrote.

- **Never the whole address.** Only the path is kept, so a code or token in the address (`?token=…`, `#…`) is not sent.
- **What a server error says is never shown or sent in production.** A database complaint can name tables or hold a secret. The Reference is sent instead, and it finds the full error in the server's log. While you run Clock Work yourself (`npm run dev`) everything is shown, because you are the one who reads it.
- **Messages written for people** (not found, not allowed, signed out, too many requests) and **errors your own browser raised** (the connection is down, a bug in a page) are included, after a net that replaces connection strings, tokens, keys and passwords written in the text. This net is a precaution, not a promise.
- **Never anything from the page's contents, your cookies, or your account** beyond the name and email an admin already sees on any report.

---

## Where it is used

| Where | What stays on screen around it |
| --- | --- |
| Every list, panel and tab that loads data (Workflows, Credentials, Explore, public workflows, profiles and the pages of other people, Billing, Notifications and their Settings, follower lists, Approvals, Assets, the admin tabs, the editor's run history) | Everything else on the page |
| `app/(dashboard)/(rest)/error.tsx`: a page with the header (Workflows, Explore, profiles, Settings, …) fails to render | The sidebar and the header |
| `app/(dashboard)/error.tsx`: a page without the header, such as the workflow editor, or that header itself fails | The sidebar |
| `app/error.tsx`: the dashboard's layout, or a sign-in page, fails | Nothing but the screen |
| `app/global-error.tsx`: the root layout fails | Nothing but the screen, with its own page, styles and no providers |

The three `error.tsx` pages and `global-error.tsx` also send the error to **Sentry** (the error pages are what notice an error the browser ran into on its own; an error raised on the server is reported there as well).

Before this, a failing page such as a profile took the sidebar and header with it and showed a bare "Application error" screen.

---

## For developers

### Using it

```tsx
import { ErrorState } from "@/components/error/error-state"

// 1. An error boundary: it finds the error the boundary caught by itself.
<ErrorBoundary fallback={<ErrorState title="Your workflows could not be loaded" />}>
    <Suspense fallback={<Loading />}><Workflows /></Suspense>
</ErrorBoundary>

// 2. A query that failed, in the middle of a page.
if (query.isError) {
    return <ErrorState compact error={query.error} title="Their workflows could not be loaded" onRetry={() => void query.refetch()} />
}

// 3. A page whose subject is gone: its own words and a way back.
<ErrorState
    error={error}
    title={missing ? "This profile isn't available" : "This profile could not be loaded"}
    actions={<Button variant="outline" size="sm" asChild><Link href="/explore">Back to Explore</Link></Button>}
/>
```

| Prop | What it does |
| --- | --- |
| `error` | What went wrong. **Left out, it is the error the surrounding error boundary caught.** |
| `title` | What failed, as a short heading ("Billing couldn't load"). Left out, the kind of error says it. Write what failed, not what the error was. |
| `description` | A sentence under the heading. Left out, the kind of error says it. |
| `onRetry` | What **Try again** does. Left out: reset the surrounding boundary (asking failed queries again first), or reload the page when there is none. |
| `retry` | Force **Try again** on or off. By default it shows for network, server, busy and app errors, and not for missing, forbidden and signed-out. |
| `actions` | More buttons, between **Try again** and **Report this problem**. |
| `report` | `false` hides **Report this problem**. Signed-out errors never offer it. |
| `compact` | A smaller panel, for a section of a page. |
| `fill` | For a whole page: centred in the space there is, with a width limit. |
| `className` | Extra classes (use `w-auto` with a margin). |

It needs **no providers**: the report is a plain `fetch` to `/api/feedback`, which is why `global-error` can use it. Don't add toasts or tRPC hooks to it.

Keep the **names** `CredentialsError`, `ExploreError`, `WorkflowsError` and `EditorError`: the pages import them. They are one-line components that hand over to `ErrorState`.

### How it works

- **`lib/error-info.ts`** (pure, no imports, the same on the server and in the browser). `describeError(error)` never throws, whatever it is given (a string, `null`, an object whose getters throw). It reads the **kind** from tRPC's code (`UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `TOO_MANY_REQUESTS`, anything else is a server error), from an HTTP status, from a Next `digest` (the reference of a server-side error; Next hides such a message in production, so the digest is how a server error is recognised), or from the words (`Failed to fetch`, `Load failed`, … are the network). A message is kept only where it is safe (see above), cleaned by `redact()` and cut to 400 characters.
- **`features/feedback/error-report.ts`** builds the report (`buildErrorReport`): the fields of a normal bug report, cut to the Feedback limits, with the path only. **The dialog shows this same text** before it is sent. **`features/feedback/send.ts`** posts it (`sendFeedback`, shared with the Feedback page's own form). It throws `SendFeedbackError` with the status for a refusal (401 sign in, 429 too many, 413, …) and lets a network failure through as it is.
- **`components/error/error-state.tsx`** is the screen. **`report-problem.tsx`** is the button and form. **`retry-queries.ts`** asks failed queries again: a query that failed keeps its error until it is asked again, so a boundary that only rendered again would fail at once; each failed query is reset by its key, which also refetches the ones still on screen. **`route-error.tsx`** is what the `error.tsx` files show: it reports to Sentry and passes Next's own `unstable_retry`.
- **Reading the boundary's error** works because `react-error-boundary` puts it in a context (`ErrorBoundaryContext`) around the fallback, so existing `fallback={<…Error />}` call sites needed no change.

### Code map

| File | What it holds |
| --- | --- |
| `lib/error-info.ts` | Kinds, the words for each, `describeError`, `redact`, `clip` |
| `features/feedback/error-report.ts`, `send.ts` | The report and sending it |
| `components/error/error-state.tsx`, `report-problem.tsx`, `retry-queries.ts`, `route-error.tsx` | The screen, the report form, asking queries again, the error pages' content |
| `app/error.tsx`, `app/(dashboard)/error.tsx`, `app/(dashboard)/(rest)/error.tsx`, `app/global-error.tsx` | The error pages |
| `app/api/feedback/route.ts`, `features/feedback/server/create.ts` | Where a report is saved (unchanged: validation and the 10-a-day limit live here) |

### Not done

- **A failed action** (Save, Delete, Send, …) still shows its own short toast, with no report button: an error screen is for something that couldn't be shown. A failed button press is usually something the person can fix and press again.
- **A few small notes inside dialogs and side panels** keep their own wording: the asset picker, the LinkedIn and Meta connection panels, and the editor's execution console.
- **Not-found pages** (an address that doesn't exist) are unchanged.
- **No screenshots** can be attached from the error screen (the Feedback page can).
- **Not tried end to end here:** a real failing page on a running app with Sentry and a signed-in person. The screen, the form (sent, signed out, too many reports, no connection), Try again on a boundary and on failed queries, and the report against the real `/api/feedback` route were each checked, but the `error.tsx` files themselves weren't made to fail, because that would send a test error to your Sentry.
