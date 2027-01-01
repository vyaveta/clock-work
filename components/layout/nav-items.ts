import {
    AudioLinesIcon,
    BellIcon,
    CalendarDaysIcon,
    CodeXmlIcon,
    CompassIcon,
    CreditCardIcon,
    FileTextIcon,
    GlobeIcon,
    HistoryIcon,
    IdCardIcon,
    ImagesIcon,
    KeyRoundIcon,
    LanguagesIcon,
    ListChecksIcon,
    MailCheckIcon,
    MailIcon,
    MessageCircleIcon,
    MessageSquarePlusIcon,
    Settings2Icon,
    ShieldCheckIcon,
    UserCheckIcon,
    UserRoundIcon,
    VaultIcon,
    WorkflowIcon,
    type LucideIcon,
} from "lucide-react"

/**
 * `also`: other sections that count as this item, for pages reached from it.
 * `tab`: for a page with tabs, the one this item opens, as `?tab=` in the page's address calls it.
 */
export type NavItem = { title: string; url: string; icon: LucideIcon; also?: string[]; tab?: string }

/**
 * The pages in the sidebar, apart from the campaigns (see campaigns.ts). Which of them someone sees first is decided
 * in sidebar-lists.ts. Pika opens them by name (features/pika/lib/names.ts), so a page added here should get the words
 * people call it there.
 */
export const WORKFLOWS: NavItem = { title: "Workflows", url: "/workflows", icon: WorkflowIcon }
export const CREDENTIALS: NavItem = { title: "Credentials", url: "/credentials", icon: KeyRoundIcon }
export const KEEPER: NavItem = { title: "Secret Keeper", url: "/secret-keeper", icon: VaultIcon }
export const ASSETS: NavItem = { title: "Assets", url: "/assets", icon: ImagesIcon }
export const EXECUTIONS: NavItem = { title: "Executions", url: "/executions", icon: HistoryIcon }
export const EMAILS: NavItem = { title: "Sent emails", url: "/emails", icon: MailIcon }

/** Only admins see it, as it isn't finished. The page checks too, and so does opening the browser. */
export const BROWSER: NavItem = { title: "Browser", url: "/browser", icon: GlobeIcon }

export const WORKSPACE: NavItem[] = [WORKFLOWS, CREDENTIALS, ASSETS, EXECUTIONS, EMAILS]

export const APPROVALS: NavItem = { title: "Approvals", url: "/approvals", icon: UserCheckIcon }

// People's profiles are opened from their workflows in Explore.
export const EXPLORE: NavItem = { title: "Explore", url: "/explore", icon: CompassIcon, also: ["/people"] }
export const ADMIN: NavItem = { title: "Admin panel", url: "/admin", icon: ShieldCheckIcon }
export const PIKA: NavItem = { title: "Pika", url: "/pika", icon: AudioLinesIcon }
export const NOTIFICATIONS: NavItem = { title: "Notifications", url: "/notifications", icon: BellIcon }
export const BILLING: NavItem = { title: "Billing", url: "/billing", icon: CreditCardIcon }
export const FEEDBACK: NavItem = { title: "Feedback", url: "/feedback", icon: MessageSquarePlusIcon }
export const SETTINGS: NavItem = { title: "Settings", url: "/settings", icon: Settings2Icon }
export const PROFILE: NavItem = { title: "Profile", url: "/profile", icon: UserRoundIcon }

// Parts of the campaigns, for a sidebar of someone who wants them there by themselves.
export const LANGUAGES: NavItem = { title: "Languages", url: "/campaigns/learning/languages", icon: LanguagesIcon }
export const FILES: NavItem = { title: "Files", url: "/campaigns/learning/files", icon: FileTextIcon }
export const CODEBASES: NavItem = { title: "Codebases", url: "/campaigns/learning/codebases", icon: CodeXmlIcon }
export const DRAFTS: NavItem = { title: "Review drafts", url: "/campaigns/jobs/prepared", icon: MailCheckIcon }
export const CAREER: NavItem = { title: "Career profile", url: "/campaigns/jobs/profile", icon: IdCardIcon }
export const QUEST_LIST: NavItem = { title: "Quests", url: "/campaigns/quests?tab=quests", tab: "quests", icon: ListChecksIcon }
export const TIMELINE: NavItem = { title: "Timeline", url: "/campaigns/quests?tab=timeline", tab: "timeline", icon: CalendarDaysIcon }
export const MONEY_CHAT: NavItem = { title: "Money chat", url: "/campaigns/money/chat", icon: MessageCircleIcon }

/** What is at the bottom of the sidebar, under everything else, until someone moves it. */
export const FOOT_PAGES: NavItem[] = [PIKA, SETTINGS]
/** What starts in the folder Others. */
export const OTHERS: NavItem[] = [NOTIFICATIONS, BILLING, FEEDBACK]
export const ADMIN_ONLY: NavItem[] = [ADMIN, BROWSER]
