import {
    BriefcaseBusinessIcon,
    GraduationCapIcon,
    LayoutGridIcon,
    MegaphoneIcon,
    RouteIcon,
    ScrollTextIcon,
    SunIcon,
    ZapIcon,
    type LucideIcon,
} from "lucide-react"
import type { Focus } from "@/features/welcome/lib/focus"
import { CAMPAIGNS } from "./campaigns"
import {
    APPROVALS,
    ASSETS,
    CAREER,
    CODEBASES,
    CREDENTIALS,
    DRAFTS,
    EMAILS,
    EXECUTIONS,
    EXPLORE,
    FILES,
    KEEPER,
    LANGUAGES,
    OTHERS,
    QUEST_LIST,
    TIMELINE,
    WORKFLOWS,
    type NavItem,
} from "./nav-items"

/**
 * Pages that unfold in the sidebar. `isOpen`: whether they do before anyone presses it.
 * `id`: people's own sidebars are saved with it (features/sidebar/lib/layout.ts), so it stays when a title changes.
 */
export type NavFolder = { id: string; title: string; icon: LucideIcon; items: NavItem[]; isOpen: boolean }
export type NavGroup = { id: string; label?: string; entries: (NavItem | NavFolder)[] }

export const isFolder = (entry: NavItem | NavFolder): entry is NavFolder => "items" in entry

/** The folder that leads the sidebar of someone who came for one thing. `tagline` is under the app's name. */
type Lead = { id: string; label: string; tagline: string; icon: LucideIcon; items: NavItem[] }

/** Everything about workflows. */
const AUTOMATION: NavItem[] = [WORKFLOWS, EXECUTIONS, APPROVALS, ASSETS, EMAILS]

/**
 * The sidebar for each choice on the welcome page (features/welcome/lib/focus.ts). Only what leads is listed here:
 * every other page stays in the folder it belongs to, so none can be forgotten.
 */
const LEADS: Record<Exclude<Focus, "everything">, Lead> = {
    learning: {
        id: "lead-learning",
        label: "Learning",
        icon: GraduationCapIcon,
        tagline: "Learn something new",
        items: [
            { title: "Plans", url: "/campaigns/learning", icon: RouteIcon },
            LANGUAGES,
            FILES,
            CODEBASES,
        ],
    },
    automation: {
        // The folder everyone has, only first.
        id: "automation",
        label: "Automation",
        icon: ZapIcon,
        tagline: "Workflow automation",
        items: AUTOMATION,
    },
    jobs: {
        id: "lead-jobs",
        label: "Job search",
        icon: BriefcaseBusinessIcon,
        tagline: "Find a job",
        items: [
            { title: "Jobs", url: "/campaigns/jobs", icon: BriefcaseBusinessIcon },
            DRAFTS,
            CAREER,
            // The listings come from workflows, and what they send is under Sent emails.
            WORKFLOWS,
            EMAILS,
        ],
    },
    goals: {
        id: "lead-goals",
        label: "Life Quests",
        icon: ScrollTextIcon,
        tagline: "Reach your goals",
        items: [
            { title: "Today", url: "/campaigns/quests", tab: "today", icon: SunIcon },
            QUEST_LIST,
            TIMELINE,
        ],
    },
}

/**
 * What the first page of a campaign is called beside the campaign's other parts, by its address: "Plans", not
 * "Learning". Someone who arranges their own sidebar keeps that name for it.
 */
export const LEAD_LOOKS: ReadonlyMap<string, NavItem> = new Map(
    Object.values(LEADS)
        .flatMap(({ items }) => items)
        .filter((item) => CAMPAIGNS.some(({ url }) => url === item.url))
        .map((item) => [item.url, item]),
)

/** The folders everyone has, with what isn't leading already. A campaign that leads is known by its first page. */
const foldersFor = (leading: NavItem[], isOpen: boolean): NavFolder[] => {
    const rest = (items: NavItem[]) => items.filter(({ url }) => !leading.some((item) => item.url === url))
    return [
        { id: "automation", title: "Automation", icon: ZapIcon, items: rest(AUTOMATION), isOpen },
        { id: "campaigns", title: "Campaigns", icon: MegaphoneIcon, items: rest(CAMPAIGNS), isOpen },
    ].filter(({ items }) => items.length)
}
const OTHERS_FOLDER: NavFolder = { id: "others", title: "Others", icon: LayoutGridIcon, items: OTHERS, isOpen: false }
/** Whatever someone came for needs their keys, so those are never put in a folder. */
const PLAIN = [CREDENTIALS, KEEPER, EXPLORE]

/** Pika and Settings are under all of this, at the foot of the sidebar (features/sidebar/lib/layout.ts). */
export function sidebarFor(focus: Focus): { tagline: string; groups: NavGroup[] } {
    if (focus === "everything") {
        return {
            tagline: "Workflow automation",
            groups: [
                { id: "main", entries: foldersFor([], true) },
                { id: "keys", entries: [...PLAIN, OTHERS_FOLDER] },
            ],
        }
    }
    const { id, label, tagline, icon, items } = LEADS[focus]
    return {
        tagline,
        groups: [
            { id: "main", entries: [{ id, title: label, icon, items, isOpen: true }] },
            { id: "keys", entries: [...PLAIN, ...foldersFor(items, false), OTHERS_FOLDER] },
        ],
    }
}

/** Whether someone works with workflows, who then wants to know how many runs are left. Not in a folder that starts closed. */
export const showsRuns = (groups: NavGroup[]) =>
    groups.some(({ entries }) => entries.some((entry) =>
        (isFolder(entry) ? (entry.isOpen ? entry.items : []) : [entry]).some(({ url }) => url === WORKFLOWS.url)))

/**
 * The item for the page that is open. The closest one: /campaigns/learning/files is under /campaigns/learning too.
 * `tab` is the page's own `?tab=`, null when its address says none. An item for just that tab goes before one for the
 * whole page, whichever comes first in the sidebar.
 */
export function openItem(items: NavItem[], pathname: string, tab: string | null): NavItem | undefined {
    let open: NavItem | undefined
    let length = 0
    for (const item of items) {
        const [path, query] = item.url.split("?")
        if (item.tab && (tab === null ? query : tab !== item.tab)) continue
        for (const url of [path, ...(item.also ?? [])]) {
            const fits = url.length + (item.tab ? 0.5 : 0)
            if (fits <= length || !(pathname === url || pathname.startsWith(`${url}/`))) continue
            open = item
            length = fits
        }
    }
    return open
}
