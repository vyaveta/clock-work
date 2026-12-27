# Welcome question and sidebar

People come to Clock Work for different things. After their first sign-in they are asked **What brings you to Clock Work?**, and the answer decides which pages lead their sidebar and which page opens first. That is a template: from there everyone can [arrange their own sidebar](#a-sidebar-of-ones-own).

## Set up once

```
npx prisma migrate deploy
```

Migration `20261226150000_user_focus` adds the table `user_focus`, and `20261227210000_own_sidebar` a column on it for people's own sidebars, and the table for [hidden pages](./HIDDEN_PAGES.md). They change no data that is there. Until the first has run, nobody is asked, and until the second has run, everyone has the sidebar of their template.

## The choices

| Choice | Leads the sidebar | Opens on |
| --- | --- | --- |
| **Learn something new** | Plans, Languages, Files, Codebases | Learning |
| **Automate my tasks** | Workflows, Executions, Approvals, Assets, Sent emails | Workflows |
| **Find a job** | Jobs, Review drafts, Career profile, Workflows, Sent emails | Job Search |
| **Reach my goals** | Today, Quests, Timeline | Life Quests |
| **A bit of everything** | Automation and Campaigns, both open | Workflows |

- **Credentials** is in sight for everyone, as every choice needs keys or a database.
- What someone came for is a folder at the top, open. The rest is in three folders: **Automation** (Workflows, Executions, Approvals, Assets, Sent emails), **Campaigns**, and **Others** (Notifications, Billing, Feedback). A page that leads isn't in its usual folder as well.
- **Explore** is beside Credentials, outside the folders.
- **A closed folder** is a row like any page. It shows what is waiting in it, and that you are on one of its pages. **An open one** is only a small heading, and its pages are as wide as every other. Press it to close it again.
- The card with the runs that are left is only there for people who have Workflows in sight, and not in a folder that starts closed.
- **Pika** and **Settings** come last, under everything else. Where there is room they are at the bottom, and on a small screen they scroll with the list, as does the card with the runs. Only the person's own name always stays in sight, and its menu has Settings too. Admins have the admin panel below the folders.

## When people are asked

- Once, on `/welcome`, when they open `/` (where every sign-in, invitation and the installed app starts) or the plain Workflows page. Accounts from before the question existed are asked once too.
- A link to any other page, such as one in an email, is never held up by it.
- **Skip for now** counts as **A bit of everything**.
- The answer is changed under **Settings → Sidebar**. It is saved to the account, so it is the same on every device.
- A choice whose first page an admin hid isn't offered.
- "Pika, go home" opens the page that goes with the answer.

## A sidebar of one's own

**Settings → Sidebar** is where everyone arranges theirs. **Customise sidebar** in the account menu, and at the foot of the sidebar, opens it. Neither can be moved or hidden.

- **Favourites** are at the top of the sidebar. The star at the top of a page adds it, and so does the list in Settings.
- A page can go up, down, to another section, or out of the sidebar. The arrow buttons and the menu of each page do all of it with a keyboard or on a phone; with a mouse it can be dragged too.
- **New folder**, in the sidebar itself and in Settings, asks for a name and which pages go in it. Any page's menu can start one too.
- Folders and sections can be renamed, moved and removed, and a folder can start open or closed. The pages of a removed one are kept under **Not in your sidebar**.
- A page can have another name in someone's own sidebar.
- **Start from a template** puts everything back to how a choice has it. Favourites stay.

Each change is saved to the account at once.

**When the app changes.** Someone who only has favourites still follows their template, so a change to it reaches them. For someone who moved something, a page that is new goes where their template has it, or under **Not in your sidebar** if the template has no place for it. A page that no longer exists is left out. What an admin [hides](./HIDDEN_PAGES.md) is kept in its place until it is shown again.

## Where it lives

| File | What it does |
| --- | --- |
| `features/welcome/lib/focus.ts` | The choices: their words, and the page each one opens |
| `components/layout/sidebar-lists.ts` | What leads the sidebar for each choice, and the folders everyone has. What leads is taken out of its folder |
| `components/layout/app-sidebar.tsx` | Draws whichever list it is given |
| `features/sidebar/lib/layout.ts` | Someone's own sidebar: the template as a layout, fitting a saved one to the pages there are now, and every change to it |
| `features/sidebar/server/sidebar.ts` | Reads and saves it (`UserFocus.sidebar`) |
| `features/sidebar/components/customise.tsx` | Settings → Sidebar |
| `features/welcome/server/focus.ts` | Reads the answer (`UserFocus`) |
| `features/welcome/actions.ts` | What the welcome page and Settings call to save it |
| `app/page.tsx`, `app/welcome/page.tsx` | Where everyone starts, and the question |

**To add a choice**, add it to `FOCUSES`, give it a picture in `features/welcome/components/focus-icon.ts` and a list in `sidebar-lists.ts`. It is saved as text, so it needs no migration. One that is removed counts as **A bit of everything** for the people who had it.

**To add a page to the sidebar**, add it to a folder in `sidebar-lists.ts` (`AUTOMATION`, or `OTHERS` in `nav-items.ts`), or to `PLAIN` for one outside the folders. A new campaign finds its own way into Campaigns. Add it to `features/sidebar/lib/pages.ts` too, which is what people can choose from.

Tests: `npm run test:welcome` and `npm run test:sidebar`.
