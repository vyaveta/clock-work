import {
    BriefcaseBusinessIcon,
    CalendarDaysIcon,
    CodeXmlIcon,
    FileTextIcon,
    IdCardIcon,
    LanguagesIcon,
    LayoutGridIcon,
    ListChecksIcon,
    MailCheckIcon,
    MegaphoneIcon,
    RouteIcon,
    SunIcon,
    type LucideIcon,
} from "lucide-react"
import type { Focus } from "@/features/welcome/lib/focus"
import { CAMPAIGNS } from "./campaigns"
import { APPROVALS, ASSETS, CREDENTIALS, EMAILS, EXECUTIONS, EXPLORE, WORKFLOWS, WORKSPACE, type NavItem } from "./nav-items"

/** Pages that unfold in the sidebar. `isOpen`: whether they do before anyone presses it. */
export type NavFolder = { title: string; icon: LucideIcon; items: NavItem[]; isOpen: boolean }
export type NavGroup = { label?: string; entries: (NavItem | NavFolder)[] }

export const isFolder = (entry: NavItem | NavFolder): entry is NavFolder => "items" in entry

/** What leads the sidebar of someone who came for one thing. `tagline` is under the app's name. */
type Lead = { label: string; tagline: string; items: NavItem[] }

/**
 * The sidebar for each choice on the welcome page (features/welcome/lib/focus.ts). Only what leads is listed here:
 * every other page finds its own way into More tools, so none can be forgotten.
 */
const LEADS: Record<Exclude<Focus, "everything">, Lead> = {
    learning: {
        label: "Learning",
        tagline: "Learn something new",
        items: [
            { title: "Plans", url: "/campaigns/learning", icon: RouteIcon },
            { title: "Languages", url: "/campaigns/learning/languages", icon: LanguagesIcon },
            { title: "Files", url: "/campaigns/learning/files", icon: FileTextIcon },
            { title: "Codebases", url: "/campaigns/learning/codebases", icon: CodeXmlIcon },
        ],
    },
    automation: {
        label: "Automation",
        tagline: "Workflow automation",
        items: [WORKFLOWS, EXECUTIONS, APPROVALS, ASSETS, EMAILS],
    },
    jobs: {
        label: "Job search",
        tagline: "Find a job",
        items: [
            { title: "Jobs", url: "/campaigns/jobs", icon: BriefcaseBusinessIcon },
            { title: "Review drafts", url: "/campaigns/jobs/prepared", icon: MailCheckIcon },
            { title: "Career profile", url: "/campaigns/jobs/profile", icon: IdCardIcon },
            // The listings come from workflows, and what they send is under Sent emails.
            WORKFLOWS,
            EMAILS,
        ],
    },
    goals: {
        label: "Life Quests",
        tagline: "Reach your goals",
        items: [
            { title: "Today", url: "/campaigns/quests", tab: "today", icon: SunIcon },
            { title: "Quests", url: "/campaigns/quests?tab=quests", tab: "quests", icon: ListChecksIcon },
            { title: "Timeline", url: "/campaigns/quests?tab=timeline", tab: "timeline", icon: CalendarDaysIcon },
        ],
    },
}

/** Every page that can lead. A campaign counts as listed once its first page is, as they share an address. */
const EVERY_PAGE: NavItem[] = [...CAMPAIGNS, WORKFLOWS, EXECUTIONS, APPROVALS, ASSETS, EMAILS, EXPLORE]

/** The sidebar as it always was, for people who want all of it. */
const EVERYTHING: NavGroup[] = [
    {
        label: "Workspace",
        entries: [...WORKSPACE, APPROVALS, { title: "Campaigns", icon: MegaphoneIcon, items: CAMPAIGNS, isOpen: true }],
    },
    { label: "Community", entries: [EXPLORE] },
]

export function sidebarFor(focus: Focus): { tagline: string; groups: NavGroup[] } {
    if (focus === "everything") return { tagline: "Workflow automation", groups: EVERYTHING }
    const { label, tagline, items } = LEADS[focus]
    const others = EVERY_PAGE.filter(({ url }) => !items.some((item) => item.url === url))
    return {
        tagline,
        groups: [
            { label, entries: items },
            // Whatever someone came for needs their keys, so those are never put away.
            { entries: [CREDENTIALS, { title: "More tools", icon: LayoutGridIcon, items: others, isOpen: false }] },
        ],
    }
}

/** Whether someone works with workflows, who then wants to know how many runs are left. */
export const showsRuns = (groups: NavGroup[]) => groups.some(({ entries }) => entries.includes(WORKFLOWS))

/**
 * The item for the page that is open. The closest one: /campaigns/learning/files is under /campaigns/learning too.
 * `tab` is the page's own `?tab=`, null when its address says none.
 */
export function openItem(items: NavItem[], pathname: string, tab: string | null): NavItem | undefined {
    let open: NavItem | undefined
    let length = 0
    for (const item of items) {
        const [path, query] = item.url.split("?")
        if (item.tab && (tab === null ? query : tab !== item.tab)) continue
        for (const url of [path, ...(item.also ?? [])]) {
            if (url.length <= length || !(pathname === url || pathname.startsWith(`${url}/`))) continue
            open = item
            length = url.length
        }
    }
    return open
}
