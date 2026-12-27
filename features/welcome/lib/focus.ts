import { isHidden } from "@/features/sidebar/lib/hidden"

/**
 * What someone can say they use Clock Work for. They are asked once, after their first sign-in, and can change it in
 * Settings. It decides which pages lead their sidebar (components/layout/sidebar-lists.ts) and which one opens first.
 * Documented in documentation/WELCOME_AND_SIDEBAR.md.
 */
export const FOCUSES = [
  {
    id: "learning",
    label: "Learn something new",
    about: "A language, a school or college subject, or a new skill.",
    home: "/campaigns/learning",
  },
  {
    id: "automation",
    label: "Automate my tasks",
    about: "Connect your apps and let workflows do the repetitive work.",
    home: "/workflows",
  },
  {
    id: "jobs",
    label: "Find a job",
    about: "Find openings, send applications and track the replies.",
    home: "/campaigns/jobs",
  },
  {
    id: "goals",
    label: "Reach my goals",
    about: "Turn your plans into quests and earn points as you go.",
    home: "/campaigns/quests",
  },
  {
    id: "everything",
    label: "A bit of everything",
    about: "Show me all of it.",
    home: "/workflows",
  },
] as const

export type Focus = (typeof FOCUSES)[number]["id"]

/** For someone who skipped the question, or hasn't been asked: every page, in the usual order. */
export const NO_FOCUS: Focus = "everything"

/** Null for anything that isn't one of them, such as one that was removed since it was saved. */
export const readFocus = (value: unknown): Focus | null =>
  FOCUSES.find(({ id }) => id === value)?.id ?? null

/** The answers that still lead somewhere, when an admin has hidden pages. "All of it" always does. */
export const openFocuses = (hidden: readonly string[]): Focus[] =>
  FOCUSES.filter(
    ({ id, home }) => id === NO_FOCUS || !isHidden(home, hidden)
  ).map(({ id }) => id)

/** The page that opens after signing in, unless it is hidden from them: see homeIn in features/sidebar/lib/layout.ts. */
export const homeOf = (focus: Focus | null): string =>
  FOCUSES.find(({ id }) => id === (focus ?? NO_FOCUS))!.home
