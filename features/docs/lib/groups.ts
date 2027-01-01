/** Which shelf each file in documentation/ is on. One that isn't listed here is under "More", so none is forgotten. */
export const GROUPS: { title: string; docs: string[] }[] = [
  {
    title: "Privacy and security",
    docs: ["SECRET_KEEPER", "AUTH_README", "HIDDEN_PAGES"],
  },
  {
    title: "Pika and the browser",
    docs: ["PIKA", "PIKA_BROWSER", "MY_COMPUTER"],
  },
  {
    title: "Campaigns",
    docs: [
      "MONEY",
      "LIFE_QUESTS",
      "LEARNING_CAMPAIGN",
      "LANGUAGES",
      "FILE_CHATS",
      "CODEBASES",
      "JOB_SCRAPER",
      "JOB_REPLIES",
    ],
  },
  {
    title: "Workflow steps",
    docs: [
      "LOOP_AND_WEBHOOK_NODES",
      "DELAY_AND_IF_ELSE_NODES",
      "MODIFY_NODE",
      "CODE_NODE",
      "APPROVAL_NODE",
      "GMAIL_NODE",
      "GOOGLE_DRIVE_AND_GMAIL_TRIGGER",
      "GOOGLE_DOCS_NODE",
      "GOOGLE_CALENDAR_NODE",
      "GITHUB_NODES",
      "NOTION_NODE",
      "SUPABASE_AND_REDIS_NODES",
      "DISCORD_AND_SLACK_NODES",
      "TELEGRAM_AND_WHATSAPP_NODES",
      "SMS_NODE",
      "LINKEDIN_NODE",
      "IMAGE_CARD_NODE",
      "ASSETS_AND_APIFY_NODES",
    ],
  },
  {
    title: "Running the app",
    docs: [
      "README",
      "BILLING",
      "EXECUTION_LIMITS",
      "NOTIFICATIONS",
      "WAITING_LIST",
      "WELCOME_AND_SIDEBAR",
      "ERROR_SCREENS",
      "APP_METADATA",
    ],
  },
]

/** The ones that are also drawn out (components/visual). */
export const VISUAL = ["SECRET_KEEPER", "MONEY"]

/** "SECRET_KEEPER" is at /admin/documentation/secret-keeper. */
export const addressOf = (name: string) =>
  `/admin/documentation/${name.toLowerCase().replaceAll("_", "-")}`

/** Where a link in `documentation/` leads in the app. Null: to a file of the code, which isn't here. */
export function linkTo(href: string): { href: string; away: boolean } | null {
  if (/^https?:\/\//i.test(href)) return { href, away: true }
  if (href.startsWith("#")) return { href, away: false }
  const file = /^(?:\.{1,2}\/)*(?:documentation\/)?([\w-]+)\.md(#.*)?$/.exec(
    href
  )
  return file
    ? { href: `${addressOf(file[1])}${file[2] ?? ""}`, away: false }
    : null
}
