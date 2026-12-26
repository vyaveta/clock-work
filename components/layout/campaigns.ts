import { BriefcaseBusinessIcon, GraduationCapIcon, ScrollTextIcon, type LucideIcon } from "lucide-react"

export type Campaign = { title: string; url: string; icon: LucideIcon }

/**
 * Every campaign: the sidebar and the page header's breadcrumbs both read this list.
 * To add one, put its page under app/(dashboard)/(rest)/campaigns/ and add it here. The sidebar then has it in
 * the Campaigns folder, or under More tools for people who came for something else (see sidebar-lists.ts).
 */
export const CAMPAIGNS: Campaign[] = [
    { title: "Job Search", url: "/campaigns/jobs", icon: BriefcaseBusinessIcon },
    { title: "Learning", url: "/campaigns/learning", icon: GraduationCapIcon },
    { title: "Life Quests", url: "/campaigns/quests", icon: ScrollTextIcon },
]

/** Names for pages inside a campaign, by path. */
export const CAMPAIGN_PAGES: Record<string, string> = {
    "/campaigns/jobs/prepared": "Drafts to review",
    "/campaigns/jobs/profile": "Career profile",
    "/campaigns/learning/codebases": "Codebases",
    "/campaigns/learning/files": "Files",
    "/campaigns/learning/languages": "Languages",
}
