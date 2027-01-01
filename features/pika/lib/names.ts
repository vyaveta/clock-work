/**
 * What the things in the app are called, and what else people call them. The lists themselves (pages, nodes,
 * credentials, stations) belong to the parts of the app they come from; only the extra names are kept here.
 */
import { CAMPAIGN_PAGES, CAMPAIGNS } from "@/components/layout/campaigns"
import {
  ADMIN,
  APPROVALS,
  BILLING,
  BROWSER,
  EXPLORE,
  FEEDBACK,
  NOTIFICATIONS,
  PIKA,
  SETTINGS,
  WORKSPACE,
} from "@/components/layout/nav-items"
import { NODES } from "@/components/layout/node-catalog"
import {
  CREDENTIAL_TYPE_ORDER,
  CREDENTIAL_TYPES,
} from "@/features/credentials/credential-types"
import { STATIONS } from "@/features/music/lib/stations"
import { isHidden } from "@/features/sidebar/lib/hidden"
import {
  almost,
  matches,
  readWords,
  singular,
  textOf,
  trimWords,
  type Word,
} from "./text"

export type Named = { id: string; label: string; names: string[] }

/** The parts of Settings that have a page of their own. "Settings" is the first of them, for how the app looks. */
const SETTINGS_PAGES = [
  { url: "/settings/sidebar", title: "Sidebar settings" },
  { url: "/settings/notifications", title: "Notification settings" },
  { url: "/settings/computers", title: "Your computers" },
  { url: "/settings/editor", title: "Editor settings" },
  { url: "/settings/shortcuts", title: "Keyboard shortcuts" },
]

/** Whichever page opens first for them (features/welcome/lib/focus.ts). */
export const HOME_PAGE = "/"

/** The names as the patterns read them: "Lo-fi beats" is "lofi beats". */
const named = (id: string, label: string, names: string[]): Named => ({
  id,
  label,
  names: [...new Set(names.map((name) => textOf(readWords(name))))],
})

const PAGE_NAMES: Record<string, string[]> = {
  [HOME_PAGE]: ["homepage", "dashboard", "main page", "start page"],
  "/workflows": ["workflow list", "automations", "all workflows"],
  "/credentials": [
    "keys",
    "api keys",
    "credential",
    "secrets",
    "tokens",
    "connections",
    "connected accounts",
    "saved keys",
  ],
  "/secret-keeper": [
    "password manager",
    "password keeper",
    "my passwords",
    "passwords",
    "vault",
    "password vault",
  ],
  "/assets": ["pictures", "images", "media", "uploads", "asset library"],
  "/executions": [
    "runs",
    "run history",
    "execution history",
    "history",
    "logs",
    "past runs",
  ],
  "/emails": ["emails", "sent mail", "sent mails", "outbox", "email history"],
  "/browser": ["web browser", "live browser", "internet browser"],
  "/approvals": ["approval requests", "pending approvals", "things to approve"],
  "/campaigns/jobs": [
    "jobs",
    "job campaign",
    "job search campaign",
    "job hunt",
    "job listings",
    "job applications",
    "applications",
    "job replies",
    "job answers",
    "reply tracker",
  ],
  "/campaigns/learning": [
    "learning campaign",
    "learning campaigns",
    "learning plans",
    "learning page",
    "study plans",
    "courses",
    "roadmaps",
    "plans",
    "studies",
  ],
  "/campaigns/learning/languages": [
    "language",
    "language learning",
    "language campaign",
    "flashcards",
    "vocabulary",
  ],
  "/campaigns/learning/files": [
    "files",
    "file list",
    "uploaded files",
    "uploads",
    "pdf",
    "pdfs",
    "documents",
    "docs",
    "word files",
    "learning files",
    "file chat",
    "file chats",
  ],
  "/campaigns/learning/codebases": [
    "codebase",
    "code base",
    "code bases",
    "codebase list",
    "my code",
    "source code",
    "code map",
    "code maps",
    "code diagrams",
  ],
  "/campaigns/money": [
    "money",
    "my money",
    "money page",
    "money tracker",
    "money campaign",
    "payment history",
    "payment tracker",
    "expenses",
    "rent payments",
    "rent history",
  ],
  "/campaigns/money/chat": [
    "money chat",
    "payment chat",
    "chat about money",
  ],
  "/campaigns/quests": [
    "quests",
    "quest",
    "life quest",
    "quest list",
    "quest log",
    "quests campaign",
    "life quests campaign",
    "life campaign",
    "goals",
    "tasks",
    "task list",
    "to do list",
    "todo list",
    "to dos",
    "todos",
    "reminders",
    "badges",
  ],
  "/campaigns/jobs/prepared": [
    "drafts",
    "prepared applications",
    "job drafts",
    "draft applications",
  ],
  "/campaigns/jobs/profile": ["resume", "cv", "career", "job profile"],
  "/explore": [
    "community",
    "templates",
    "public workflows",
    "workflow templates",
    "shared workflows",
  ],
  "/pika": [
    "pika settings",
    "pika setup",
    "voice settings",
    "assistant settings",
    "assistant",
    "voice assistant",
    "your settings",
  ],
  "/notifications": ["alerts", "notification center", "unread notifications"],
  "/billing": [
    "subscription",
    "payments",
    "pricing",
    "pro plan",
    "upgrade",
    "invoices",
  ],
  "/feedback": [
    "bug report",
    "report a bug",
    "report a problem",
    "suggestions",
  ],
  "/settings": [
    "preferences",
    "options",
    "app settings",
    "appearance settings",
  ],
  "/settings/sidebar": [
    "customise sidebar",
    "customize sidebar",
    "customise my sidebar",
    "customize my sidebar",
    "sidebar layout",
    "sidebar template",
  ],
  "/settings/notifications": ["notification preferences", "push settings"],
  "/settings/computers": ["computer settings", "my computers", "computers"],
  "/settings/editor": ["workflow editor settings", "canvas settings"],
  "/settings/shortcuts": ["shortcuts", "shortcut list", "hotkeys"],
  "/profile": ["account", "account page", "user profile"],
}

/** For an AI: what is on a page, where its title doesn't tell. */
const PAGE_ABOUT: Record<string, string> = {
  [HOME_PAGE]: "their first page",
  "/secret-keeper":
    "their passwords and private notes, locked; you are off there and can't see or change anything",
  "/assets": "their pictures, videos and files for posts",
  "/executions": "past runs of all their workflows",
  "/emails": "emails their workflows sent",
  "/browser": "opens websites, on their own computer",
  "/campaigns/jobs": "their job list, sending applications, answers",
  "/campaigns/learning/languages":
    "words, practice and role-plays in languages they learn",
  "/campaigns/learning/codebases": "diagrams of code they add",
  "/campaigns/money":
    "what they paid to the dentist, for rent and so on, when, and what is left",
  "/campaigns/money/chat":
    "a chat with you where they send screenshots and voice messages of payments",
  "/campaigns/quests":
    "what they want to get done in life, a timeline, reminders",
  "/campaigns/jobs/prepared": "applications and follow-ups still to send",
  "/campaigns/jobs/profile": "their resume, and answers for applications",
  "/explore": "workflows other people shared",
  "/pika": "your voice, your AI, how you answer",
  "/feedback": "report a problem or an idea",
  "/settings": "theme, colors, font, text size, motion",
  "/settings/sidebar":
    "their favourites, which pages their sidebar shows and where, starting from a template",
  "/settings/notifications": "which notifications they get, push messages",
  "/settings/computers": "their own computers, for jobs that run there",
  "/settings/editor": "snap to grid, minimap, canvas background",
  "/profile": "name, photo, public profile, sign-in methods, password",
}

/**
 * The admin panel. `called`: what its tabs say, which only counts while it is open or when they say "in admin", as
 * "Feedback" is another page elsewhere. `about`: for an AI.
 */
const ADMIN_TABS: {
  url: string
  title: string
  called: string
  names: string[]
  about: string
}[] = [
  {
    url: ADMIN.url,
    title: ADMIN.title,
    called: "Accounts",
    names: ["admin", "admin page", "accounts", "users", "all accounts"],
    about: "everyone's accounts, their limits, inviting people",
  },
  {
    url: "/admin/waitlist",
    title: "Waiting list",
    called: "Waiting list",
    names: ["waitlist", "wait list", "people waiting"],
    about: "people who want an account",
  },
  {
    url: "/admin/payments",
    title: "Everyone's payments",
    called: "Payments",
    names: ["admin payments", "all payments", "revenue"],
    about: "what everyone paid",
  },
  {
    url: "/admin/announcements",
    title: "What's new",
    called: "What's new",
    names: [
      "announcements",
      "announcement",
      "whats new page",
      "whats new messages",
      "product updates",
    ],
    about: "send a notification to all users, also as a push message",
  },
  {
    url: "/admin/feedback",
    title: "Everyone's feedback",
    called: "Feedback",
    names: ["admin feedback", "user feedback", "feedback reports"],
    about: "problems and ideas people sent in",
  },
  {
    url: "/admin/documentation",
    title: "Documentation",
    called: "Documentation",
    names: ["docs", "admin docs", "admin documentation", "the documentation"],
    about: "how every part of the app is set up, used and built",
  },
  {
    url: "/admin/api",
    title: "API for other apps",
    called: "API",
    names: [
      "admin api",
      "api documentation",
      "api docs",
      "money api",
      "exposed apis",
    ],
    about: "the money API: its keys, and the guide to share with developers",
  },
  {
    url: "/admin/pages",
    title: "Hidden pages",
    called: "Pages",
    names: ["admin pages", "hide pages", "page visibility"],
    about: "hide pages from everyone who isn't an admin, or show them again",
  },
]

export const ADMIN_PAGES: Named[] = ADMIN_TABS.map(({ url, title, names }) =>
  named(url, title, [title, ...names])
)
const ADMIN_TAB_NAMES: Named[] = ADMIN_TABS.map(
  ({ url, title, called, names }) =>
    named(url, title, [called, title, ...names])
)

const inAdminPanel = (page: string) => page.startsWith(ADMIN.url)
export const isAdminPage = (page: string) =>
  inAdminPanel(page) || page === BROWSER.url

export const PAGES: Named[] = [
  ...[
    ...WORKSPACE,
    APPROVALS,
    ...CAMPAIGNS,
    ...Object.entries(CAMPAIGN_PAGES).map(([url, title]) => ({ url, title })),
    EXPLORE,
    PIKA,
    NOTIFICATIONS,
    BILLING,
    FEEDBACK,
    SETTINGS,
    ...SETTINGS_PAGES,
    BROWSER,
    { url: "/profile", title: "Profile" },
    { url: HOME_PAGE, title: "Home" },
  ].map(({ url, title }) =>
    named(url, title, [title, ...(PAGE_NAMES[url] ?? [])])
  ),
  ...ADMIN_PAGES,
]

/** For anyone but an admin, "What's new" is the messages themselves, and not the page they are written on. */
const OPEN_TO_ALL = PAGES.filter(({ id }) => !isAdminPage(id)).map((page) =>
  page.id === NOTIFICATIONS.url
    ? { ...page, names: [...page.names, "whats new"] }
    : page
)

/** `hidden`: what an admin hid, for someone who isn't one. */
export const pagesFor = (isAdmin: boolean, hidden: readonly string[] = []) =>
  isAdmin ? PAGES : OPEN_TO_ALL.filter(({ id }) => !isHidden(id, hidden))

/** "/emails (Sent emails: emails their workflows sent)". */
export const pagesForAi = (isAdmin: boolean, hidden: readonly string[] = []) =>
  pagesFor(isAdmin, hidden).map(({ id, label }) => {
    const about =
      PAGE_ABOUT[id] ?? ADMIN_TABS.find(({ url }) => url === id)?.about
    return `${id} (${label}${about ? `: ${about}` : ""})`
  })

const IN_ADMIN = "(the|my)? admin (panel|page|section|area|dashboard|tab)?"
const IN_MENU =
  "(the|my)? (left|main|side)? (sidebar|side bar|menu|navigation|navigation bar|nav)"

/** Where in the app it is, if they say so: "payments in the admin panel", "credentials in the sidebar". */
function placed(said: Word[]) {
  const inAdmin = matches(
    said,
    `{name} (in|on|under|from|of|at|inside) ${IN_ADMIN}`,
    `${IN_ADMIN} {name}`
  )?.name
  const name =
    inAdmin ?? matches(said, `{name} (in|on|under|from|at) ${IN_MENU}`)?.name
  return name
    ? {
        admin: inAdmin !== undefined,
        name: trimWords(name, ["the", "my"], ["page", "tab", "section"]),
      }
    : null
}

/** The page someone means. In the admin panel its own tabs come first. */
export function pickPage(
  said: Word[],
  { isAdmin, path }: { isAdmin: boolean; path: string }
): ReturnType<typeof pick> {
  const place = placed(said)
  if (place && (isAdmin || !place.admin)) {
    const there = pick(
      place.name,
      place.admin ? ADMIN_TAB_NAMES : pagesFor(isAdmin)
    )
    if (there) return there
  }
  const tab = isAdmin && inAdminPanel(path) ? pick(said, ADMIN_TAB_NAMES) : null
  if (tab && "item" in tab && tab.score > 0.94) return tab
  return pick(said, pagesFor(isAdmin))
}

/** Asking for one of these leaves more than one node to choose from, so Pika asks which. */
const ANY_AI = ["ai", "ai model", "ai step", "llm", "language model"]
const ANY_TRIGGER = ["trigger", "start trigger", "starting point"]

const NODE_NAMES: Record<string, string[]> = {
  MANUAL_TRIGGER: [
    "manual trigger",
    "manual",
    "manual start",
    "start button",
    "button",
    "button click",
    ...ANY_TRIGGER,
  ],
  SCHEDULE_TRIGGER: [
    "schedule trigger",
    "scheduler",
    "scheduled trigger",
    "timer",
    "cron",
    "cron job",
    ...ANY_TRIGGER,
  ],
  WEBHOOK_TRIGGER: ["webhook trigger", "url trigger", ...ANY_TRIGGER],
  GOOGLE_SHEETS_TRIGGER: ["sheets trigger", "sheet trigger", "new row"],
  RSS_TRIGGER: ["feed trigger", "new article", "new articles"],
  GMAIL_TRIGGER: [
    "email trigger",
    "mail trigger",
    "new email",
    "incoming email",
    "email received",
    ...ANY_TRIGGER,
  ],
  GOOGLE_FORM_TRIGGER: [
    "google form trigger",
    "form trigger",
    "form",
    "google forms",
    "form response",
  ],
  GITHUB_TRIGGER: ["github trigger", "github event"],
  STRIPE_TRIGGER: ["stripe trigger", "payment trigger", "payment"],
  GEMINI: ["google ai", "gemini ai", ...ANY_AI],
  OPENAI: ["gpt", "chatgpt"],
  ANTHROPIC: ["claude"],
  GROQ: ["groq ai", ...ANY_AI],
  OPENROUTER: [...ANY_AI],
  CLOUDFLARE_AI: ["cloudflare", "workers ai"],
  NVIDIA: ["nvidia ai"],
  GMAIL_SEND: [
    "email",
    "mail",
    "send email",
    "send an email",
    "send mail",
    "send gmail",
    "gmail message",
  ],
  GOOGLE_SHEETS: ["sheets", "sheet", "google sheet", "spreadsheet", "excel"],
  GOOGLE_DOCS: ["docs", "google doc", "document"],
  GOOGLE_DRIVE: ["drive"],
  GOOGLE_CALENDAR: ["calendar", "calendar event"],
  GOOGLE_MEET: ["meet", "meeting", "video meeting"],
  FACEBOOK_POST: ["facebook", "facebook post", "facebook page"],
  INSTAGRAM_POST: ["instagram", "instagram post", "reel"],
  LINKEDIN_POST: ["linkedin", "linkedin post"],
  ASSETS: [
    "asset",
    "picture",
    "stored picture",
    "my own storage",
    "own storage",
  ],
  IMAGE_CARD: [
    "image card",
    "picture card",
    "quote card",
    "quote image",
    "quote picture",
    "text to image",
    "text to picture",
    "poster",
    "design a post",
  ],
  DISCORD_MESSAGE: ["discord", "discord message"],
  SLACK_MESSAGE: ["slack", "slack message"],
  TELEGRAM_MESSAGE: ["telegram", "telegram message", "telegram bot"],
  WHATSAPP_MESSAGE: ["whatsapp", "whatsapp message"],
  SMS_MESSAGE: ["sms", "text message", "twilio", "text"],
  HTTP_REQUEST: ["http", "api", "api call", "api request", "request", "fetch"],
  JOB_SCRAPER: ["job scraper", "jobs", "job finder", "find jobs"],
  GITHUB: ["github action", "github issue"],
  APIFY: ["scraper", "web scraper", "web scraping"],
  HR_EMAIL_FINDER: ["hr emails", "hr email finder", "recruiter emails"],
  RSS_READ: [
    "rss",
    "rss feed",
    "feed",
    "read rss",
    "news feed",
    "news",
    "google news",
    "headlines",
  ],
  SUPABASE: ["postgres"],
  NOTION: ["notion page", "notion database"],
  IF_ELSE: ["if", "if else", "condition", "branch", "if condition"],
  FOR_EACH: ["for each", "loop", "for loop", "repeat", "foreach"],
  MODIFY: ["variable", "variables", "set variable", "edit variables"],
  CODE: ["javascript", "js", "script", "code block", "function"],
  DELAY: ["wait", "pause", "sleep"],
  APPROVAL: ["human approval", "ask for approval", "review", "manual approval"],
}

export const NODE_CHOICES: Named[] = NODES.map(({ type, label, category }) => {
  // GitHub is a trigger and an action, both labelled "GitHub". Said alone it means the action.
  const shared =
    category === "trigger" &&
    NODES.some((other) => other.type !== type && other.label === label)
  return named(type, label, [
    shared ? `${label} trigger` : label,
    ...(NODE_NAMES[type] ?? []),
  ])
})

/** Steps that ask an AI: any of them can summarise or write. */
export const AI_NODES = new Set<string>(
  NODES.filter(({ category }) => category === "ai").map(({ type }) => type)
)

const CREDENTIAL_NAMES: Partial<Record<string, string[]>> = {
  GEMINI: ["google ai studio", "google ai"],
  OPENAI: ["gpt", "chatgpt"],
  ANTHROPIC: ["claude"],
  META_APP: ["facebook", "instagram", "meta"],
  LINKEDIN_APP: ["linkedin"],
  TELEGRAM_BOT: ["telegram bot"],
  TWILIO: ["sms"],
  SUPABASE: ["postgres"],
  VECTOR_DB: [
    "vector db",
    "vectordb",
    "database",
    "neon",
    "neon database",
    "postgres",
    "postgres database",
    "supabase database",
    "pgvector",
    "database url",
    "connection string",
    "connection url",
  ],
  GOOGLE_TTS: ["google cloud", "google voices", "google cloud voice"],
  ELEVENLABS: ["11 labs"],
}

export const CREDENTIAL_CHOICES: Named[] = CREDENTIAL_TYPE_ORDER.map((type) =>
  named(type, CREDENTIAL_TYPES[type].label, [
    CREDENTIAL_TYPES[type].label,
    ...(CREDENTIAL_NAMES[type] ?? []),
  ])
)

const STATION_NAMES: Record<string, string[]> = {
  lofi: [
    "chill",
    "lofi",
    "lofi music",
    "beats",
    "study music",
    "study beats",
    "chill beats",
  ],
  calm: [
    "relaxing",
    "soothing",
    "calm music",
    "relaxing music",
    "ambient",
    "soft music",
    "peaceful",
  ],
  classical: ["classical music", "piano", "chopin", "debussy", "satie"],
  rain: [
    "rain sounds",
    "rain sound",
    "thunder",
    "white noise",
    "nature sounds",
  ],
}

export const STATION_CHOICES: Named[] = STATIONS.map(({ id, label }) =>
  named(id, label, [label, ...(STATION_NAMES[id] ?? [])])
)

export type Match = { item: Named; score: number }

/** Whether two words are the same, give or take an "s" or a slip of the finger. */
export const sameWord = (a: string, b: string) =>
  singular(a) === singular(b) || almost(a, b)

/** How well what was said fits a name: 1 when it is the name, less for part of it or for words too many. */
function fit(said: string[], name: string[]): number {
  if (said.join(" ") === name.join(" ")) return 1
  const found = said.filter((word) => name.some((part) => sameWord(word, part)))
  const covered = name.filter((part) =>
    said.some((word) => sameWord(word, part))
  )
  if (!found.length) return 0
  if (found.length === said.length && covered.length === name.length)
    return said.length === name.length ? 0.96 : 0.9
  // Part of the name: "sheets" for "Google Sheets".
  if (found.length === said.length)
    return 0.55 + 0.35 * (covered.length / name.length)
  // The name with other words around it: "gmail with the report".
  if (covered.length === name.length)
    return 0.45 + 0.4 * (found.length / said.length)
  return (
    0.4 * Math.min(found.length / said.length, covered.length / name.length)
  )
}

/** The things whose name fits best, best first. */
export function rank(said: Word[], choices: readonly Named[]): Match[] {
  const words = said.map((word) => word.text)
  if (!words.length) return []
  return choices
    .map((item) => ({
      item,
      score: Math.max(...item.names.map((name) => fit(words, name.split(" ")))),
    }))
    .filter((match) => match.score > 0.3)
    .sort((a, b) => b.score - a.score)
}

/** What each thing is called in a question. Those with the same name get something to tell them apart. */
export function labelsFor<T>(
  items: readonly T[],
  labelOf: (item: T) => string,
  apart: (item: T) => string
): string[] {
  const labels = items.map(labelOf)
  const key = (label: string) => label.trim().toLowerCase()
  const times = new Map<string, number>()
  for (const label of labels)
    times.set(key(label), (times.get(key(label)) ?? 0) + 1)
  return labels.map((label, index) =>
    times.get(key(label))! > 1 ? `${label} (${apart(items[index])})` : label
  )
}

/** Good enough to act on without asking. */
export const CLEAR = 0.75

/** The one thing that was meant, or the few it could be. */
export function pick(
  said: Word[],
  choices: readonly Named[]
): { item: Named; score: number } | { between: Named[] } | null {
  const ranked = rank(said, choices)
  const [first] = ranked
  if (!first || first.score < CLEAR) return null
  // Its name, word for word, is no question: "accounts" isn't "account".
  const most = first.score === 1 ? 0.01 : 0.05
  const close = ranked.filter((match) => first.score - match.score < most)
  return close.length > 1
    ? { between: close.slice(0, 4).map((match) => match.item) }
    : first
}
