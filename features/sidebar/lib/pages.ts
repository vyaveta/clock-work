/**
 * Every page a sidebar can have, and which of them an admin can hide. Nothing here reads who someone is: the server
 * does, in lib/page-access.ts. Documented in documentation/HIDDEN_PAGES.md.
 */
import { CAMPAIGNS } from "@/components/layout/campaigns"
import {
  ADMIN_ONLY,
  APPROVALS,
  CAREER,
  CODEBASES,
  DRAFTS,
  EXPLORE,
  FEEDBACK,
  FILES,
  FOOT_PAGES,
  KEEPER,
  LANGUAGES,
  MONEY_CHAT,
  NOTIFICATIONS,
  OTHERS,
  PIKA,
  PROFILE,
  QUEST_LIST,
  TIMELINE,
  WORKSPACE,
  type NavItem,
} from "@/components/layout/nav-items"

const PARTS = [
  LANGUAGES,
  FILES,
  CODEBASES,
  DRAFTS,
  CAREER,
  QUEST_LIST,
  TIMELINE,
  MONEY_CHAT,
]

/** What someone can put in their sidebar. A page is known by its address, which is what gets saved. */
export const pagesOf = (isAdmin: boolean): NavItem[] => [
  ...WORKSPACE,
  APPROVALS,
  KEEPER,
  ...CAMPAIGNS,
  ...PARTS,
  EXPLORE,
  ...OTHERS,
  ...FOOT_PAGES,
  PROFILE,
  ...(isAdmin ? ADMIN_ONLY : []),
]

const EVERY = new Map(pagesOf(true).map((item) => [item.url, item]))
export const pageAt = (url: string) => EVERY.get(url)

/** The pages an admin can hide, a campaign before its parts. `also`: what goes with it that isn't on the page itself. */
export const HIDEABLE: { page: NavItem; also?: string }[] = [
  {
    page: WORKSPACE[0],
    also: "The editor too. Workflows that run on a schedule or a webhook keep running.",
  },
  {
    page: WORKSPACE[1],
    also: "Nobody can add or change a key then. Saved keys keep working where they are used.",
  },
  ...WORKSPACE.slice(2).map((page) => ({ page })),
  {
    page: APPROVALS,
    also: "Links in approval emails keep working, so no workflow gets stuck.",
  },
  {
    page: KEEPER,
    also: "Vaults stay as they are, in people's own databases.",
  },
  ...CAMPAIGNS.flatMap(({ url }) => {
    const parts = PARTS.filter((part) => !part.tab && part.url.startsWith(url))
    return [
      {
        page: pageAt(url)!,
        also: parts.length
          ? `The whole campaign, with ${parts.map(({ title }) => title).join(", ")}.`
          : undefined,
      },
      ...parts.map((page) => ({ page })),
    ]
  }),
  { page: EXPLORE, also: "People's public profiles too." },
  {
    page: PIKA,
    also: "The assistant itself too: its button, its panel and its answers. Voices inside Learning and Life Quests stay, and so does the chat in Money.",
  },
  {
    page: NOTIFICATIONS,
    also: "The bell too. Push messages, and choosing them in Settings, stay.",
  },
  { page: FEEDBACK, also: "Reporting a problem from an error screen stays." },
]
export const HIDEABLE_IDS = HIDEABLE.map(({ page }) => page.url)

/** Pages that are never hidden, and why. */
export const ALWAYS_OPEN: { title: string; why: string }[] = [
  {
    title: "Settings and Profile",
    why: "People change their password and sign out other devices there.",
  },
  { title: "Billing", why: "Anyone who pays has to be able to cancel." },
  { title: "Admin panel and Browser", why: "Only admins can open them." },
  {
    title: "Sign-in, sign-up, privacy and terms",
    why: "Nobody could get in, or read what they agree to.",
  },
]
