# Welcome question and sidebar

People come to Clock Work for different things. After their first sign-in they are asked **What brings you to Clock Work?**, and the answer decides which pages lead their sidebar and which page opens first. Nothing is hidden for good: every other page is under **More tools**.

## Set up once

```
npx prisma migrate deploy
```

Migration `20261226150000_user_focus` adds the table `user_focus`. It changes no data that is there. Until it has run, nobody is asked, and everyone has the usual sidebar.

## The choices

| Choice | Leads the sidebar | Opens on |
| --- | --- | --- |
| **Learn something new** | Plans, Languages, Files, Codebases | Learning |
| **Automate my tasks** | Workflows, Executions, Approvals, Assets, Sent emails | Workflows |
| **Find a job** | Jobs, Review drafts, Career profile, Workflows, Sent emails | Job Search |
| **Reach my goals** | Today, Quests, Timeline | Life Quests |
| **A bit of everything** | Every page, with the campaigns in a folder | Workflows |

- **Credentials** is in sight for everyone, as every choice needs keys or a database.
- **More tools** starts closed. Closed, it still shows how many approvals are waiting, and that you are on one of its pages.
- The card with the runs that are left is only there for people who have Workflows in sight.
- Pika, Notifications, Billing, Feedback and Settings are at the bottom for everyone, and the admin panel is above them for admins.

## When people are asked

- Once, on `/welcome`, when they open `/` (where every sign-in, invitation and the installed app starts) or the plain Workflows page. Accounts from before the question existed are asked once too.
- A link to any other page, such as one in an email, is never held up by it.
- **Skip for now** counts as **A bit of everything**.
- The answer is changed under **Settings → Your sidebar**. It is saved to the account, so it is the same on every device.
- "Pika, go home" opens the page that goes with the answer.

## Where it lives

| File | What it does |
| --- | --- |
| `features/welcome/lib/focus.ts` | The choices: their words, and the page each one opens |
| `components/layout/sidebar-lists.ts` | What leads the sidebar for each choice. More tools is worked out from it: every page that isn't listed |
| `components/layout/app-sidebar.tsx` | Draws whichever list it is given |
| `features/welcome/server/focus.ts` | Reads and saves the answer (`UserFocus`) |
| `features/welcome/actions.ts` | What the welcome page and Settings call to save it |
| `app/page.tsx`, `app/welcome/page.tsx` | Where everyone starts, and the question |

**To add a choice**, add it to `FOCUSES`, give it a picture in `features/welcome/components/focus-icon.ts` and a list in `sidebar-lists.ts`. It is saved as text, so it needs no migration. One that is removed counts as **A bit of everything** for the people who had it.

**To add a page to the sidebar**, add it to `EVERY_PAGE` and, for people who want all of it, to `EVERYTHING`, both in `sidebar-lists.ts`. A new campaign finds its own way into both.

Tests: `npm run test:welcome`.
