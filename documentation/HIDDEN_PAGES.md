# Hiding pages

An admin can hide a page from everyone who isn't an admin, and show it again at any time, under **Admin → Pages**.

## Set up once

```
npx prisma migrate deploy
```

Migration `20261227210000_own_sidebar` adds the table `hidden_page` and the column `sidebar` on `user_focus`. It changes no data that is there. Until it has run, nothing is hidden and everyone keeps their template sidebar; a favourite or an arrangement can't be saved yet, and the app says so.

## What hiding a page does

For everyone but admins, from the next thing they do:

- Its address says **This page isn't available**, also when it is typed in, bookmarked or in an old message.
- It is gone from the sidebar, their favourites, the page for arranging the sidebar, the first page after signing in, the welcome question, and what Pika can open. Buttons that lead to it are gone too.
- The requests that belong to the page are refused by the server (`FORBIDDEN` from tRPC, 403 from an API route), so going around the page doesn't help.

Nothing is deleted. Each person's place for the page is kept, so it is back where they had it, also as a favourite, once it is shown again.

Admins still see and open every page. A hidden one has a crossed-out eye in their sidebar and a note at the top.

Hiding a campaign hides its parts. Hiding **Explore** hides people's public profiles too, and hiding **Pika** turns the assistant off, while the voices inside Learning and Life Quests, and the Money chat, stay.

## What can't be hidden

Settings, Profile, Billing, the admin panel, and the pages for signing in, signing up, privacy and terms. The server refuses these, not only the screen. Browser is only for admins already.

## What hiding a page doesn't do

It takes a page away. It isn't a switch for everything behind it:

- **What already runs goes on.** Workflows on a schedule or a webhook, emails in the queue and reminders are not stopped.
- **Links in approval emails keep working**, so a workflow that waits for an answer isn't stuck.
- **Saved keys are still used** by workflows, and a step can still list the keys there are to choose from.
- **Pages share some data.** The editor can still use Assets while Workflows is open, and something two pages use is only refused once both are hidden. The parts of Job Search share their requests with the campaign: hiding only **Review drafts** takes its page away, and hiding **Job Search** closes the requests too.
- **Files someone already has the address of still open for them**: their own pictures and documents, and profile photos.
- **Reporting a problem** from an error screen, and choosing notifications in Settings, still work.
- A few links inside the text of other pages stay, and lead to **This page isn't available**.

## How it works

| File | What it does |
| --- | --- |
| `features/sidebar/lib/pages.ts` | Every page there is, which can be hidden, and what the admin is told about each |
| `features/sidebar/lib/hidden.ts` | Whether an address belongs to a hidden page |
| `lib/page-access.ts` | The check: `requirePage` for pages, `refuseHidden` for API routes |
| `trpc/init.ts` | `pageProcedure("/assets")`, for what belongs to a page |
| `features/sidebar/server/routers.ts` | `pages.hidden` and `pages.setHidden`, for admins only |
| `features/sidebar/components/pages-panel.tsx` | Admin → Pages |
| `components/error/page-missing.tsx` | This page isn't available |

**For a new page**, call `requirePage("/its-address")` in its `page.tsx`, use `pageProcedure` for its tRPC procedures and `refuseHidden` in its API routes, and add it to `nav-items.ts` and `pages.ts`. `npm run test:sidebar` fails when a page forgets to ask.
