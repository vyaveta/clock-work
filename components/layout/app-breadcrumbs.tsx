"use client"

import { Fragment, useCallback, useSyncExternalStore } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { notifyManager, useQueryClient, type QueryKey } from "@tanstack/react-query"
import {
    Breadcrumb,
    BreadcrumbItem,
    BreadcrumbLink,
    BreadcrumbList,
    BreadcrumbPage,
    BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { cn } from "@/lib/utils"
import { codebaseOptions } from "@/features/codebases/client/queries"
import { ALL_FILES } from "@/features/documents/types"
import { SETTINGS_PARTS } from "@/features/settings/parts"
import { useTRPC } from "@/trpc/client"
import { CAMPAIGN_PAGES, CAMPAIGNS } from "./campaigns"

type Crumb = { label: string; href?: string }

const SECTIONS: Record<string, Crumb> = {
    workflows: { label: "Workflows", href: "/workflows" },
    credentials: { label: "Credentials", href: "/credentials" },
    "secret-keeper": { label: "Secret Keeper", href: "/secret-keeper" },
    executions: { label: "Executions", href: "/executions" },
    emails: { label: "Sent emails", href: "/emails" },
    browser: { label: "Browser", href: "/browser" },
    // A folder in the sidebar, not a page of its own.
    campaigns: { label: "Campaigns" },
    admin: { label: "Admin", href: "/admin" },
    billing: { label: "Billing", href: "/billing" },
    notifications: { label: "Notifications", href: "/notifications" },
    feedback: { label: "Feedback", href: "/feedback" },
    pika: { label: "Pika", href: "/pika" },
    settings: { label: "Settings", href: "/settings" },
    profile: { label: "Profile", href: "/profile" },
    explore: { label: "Explore", href: "/explore" },
    // Profiles are opened from Explore, so they sit under it.
    people: { label: "Explore", href: "/explore" },
}

/** Names of what a page shows, from data it has already loaded. */
type Names = { credential?: string; workflow?: string; person?: string; plan?: string; part?: string }

/** The trail for a path, ending with the page you're on. */
function trailFor([section, second, third, fourth]: string[], names: Names): Crumb[] {
    const root = SECTIONS[section]
    if (!root) return []
    switch (section) {
        case "credentials":
            if (!second) return [root]
            return [root, { label: second === "new" ? "New credential" : names.credential || "Credential" }]
        case "explore":
            return second ? [root, { label: names.workflow || "Workflow" }] : [root]
        case "people":
            return [root, { label: names.person || "Profile" }]
        case "executions":
            return second ? [root, { label: "Run details" }] : [root]
        case "admin":
            if (second === "feedback") return [root, { label: "Feedback" }]
            if (second === "announcements") return [root, { label: "What's new" }]
            if (second === "documentation") return [root, { label: "Documentation", href: "/admin/documentation" }]
            if (second === "pages") return [root, { label: "Pages" }]
            if (second === "api") return [root, { label: "API" }]
            return second === "payments" ? [root, { label: "Payments" }] : [root]
        case "settings": {
            const part = SETTINGS_PARTS.find(({ href }) => href === `/settings/${second}`)
            return part ? [root, { label: part.label }] : [root]
        }
        case "campaigns": {
            const campaign = CAMPAIGNS.find((item) => item.url === `/campaigns/${second}`)
            if (!campaign) return [root]
            const crumb = { label: campaign.title, href: campaign.url }
            // A learning plan's page is named after the plan.
            const path = `${campaign.url}/${third}`
            const page = third ? (CAMPAIGN_PAGES[path] ?? names.plan) : undefined
            if (!page) return [root, crumb]
            // A file someone talks to Pika about has a page of its own, named after the file. So have a language and a codebase.
            return fourth && names.part
                ? [root, crumb, { label: page, href: path }, { label: names.part }]
                : [root, crumb, { label: page }]
        }
        default:
            return [root]
    }
}

/**
 * Data a page has loaded, read without adding the query to the cache. A disabled useQuery would add
 * an empty entry before the page's prefetched data arrives, and TanStack Query then holds that data
 * back until after the first render, so the page fetches it again on the server, without cookies.
 * Changes are passed on after the render that caused them, as TanStack Query's own hooks do.
 */
function useCached<TKey extends QueryKey>(queryKey: TKey | null) {
    const queryClient = useQueryClient()
    const subscribe = useCallback((onChange: () => void) => queryClient.getQueryCache().subscribe(notifyManager.batchCalls(onChange)), [queryClient])
    return useSyncExternalStore(subscribe, () => (queryKey ? queryClient.getQueryData(queryKey) : undefined), () => undefined)
}

/** Where you are, shown in the page header. On narrow screens only the current page is shown. */
export function AppBreadcrumbs() {
    const pathname = usePathname()
    const trpc = useTRPC()
    const parts = pathname.split("/").filter(Boolean)
    const credentialId = parts[0] === "credentials" && parts[1] && parts[1] !== "new" ? parts[1] : ""
    const publicId = parts[0] === "explore" && parts[1] ? parts[1] : ""
    const userId = parts[0] === "people" && parts[1] ? parts[1] : ""
    const [learning = "", part = ""] = parts[0] === "campaigns" && parts[1] === "learning" ? parts.slice(2) : []
    const planId = ["files", "languages", "codebases"].includes(learning) ? "" : learning
    const fileId = learning === "files" ? part : ""
    const languageId = learning === "languages" ? part : ""
    const codebaseId = learning === "codebases" ? part : ""
    // Each page has already loaded what it shows, so these only read what's there and never fetch.
    const credential = useCached(credentialId ? trpc.credentials.getOne.queryKey({ id: credentialId }) : null)
    const workflow = useCached(publicId ? trpc.explore.get.queryKey({ publicId }) : null)
    const person = useCached(userId ? trpc.people.get.queryKey({ userId }) : null)
    const plan = useCached(planId ? trpc.learning.get.queryKey({ planId }) : null)
    const file = useCached(fileId && fileId !== ALL_FILES ? trpc.files.get.queryKey({ id: fileId }) : null)
    const languages = useCached(languageId ? trpc.languages.list.queryKey() : null)
    const codebase = useCached(codebaseId ? codebaseOptions(codebaseId).queryKey : null)
    const trail = trailFor(parts, {
        credential: credential?.name,
        workflow: workflow?.name,
        person: person ? (person.visible ? person.person.name : "Private profile") : undefined,
        plan: planId ? (plan?.title ?? "Plan") : undefined,
        part:
            fileId === ALL_FILES
                ? "All files"
                : fileId
                  ? (file?.name ?? "File")
                  : languageId
                    ? (languages?.find(({ language }) => language === languageId)?.name ?? "Language")
                    : codebaseId
                      ? (codebase?.name ?? "Codebase")
                      : undefined,
    })
    if (!trail.length) return null
    // A longer trail needs more room beside the sidebar.
    const long = trail.length > 3

    return (
        <Breadcrumb className="min-w-0">
            <BreadcrumbList className="flex-nowrap">
                {trail.map((crumb, index) => {
                    const current = index === trail.length - 1
                    return (
                        <Fragment key={`${index}-${crumb.label}`}>
                            {index > 0 && <BreadcrumbSeparator className={cn("hidden", long ? "lg:block" : "md:block")} />}
                            <BreadcrumbItem className={current ? "min-w-0" : cn("hidden shrink-0", long ? "lg:inline-flex" : "md:inline-flex")}>
                                {current ? (
                                    <BreadcrumbPage className="truncate font-medium">{crumb.label}</BreadcrumbPage>
                                ) : crumb.href ? (
                                    <BreadcrumbLink asChild>
                                        <Link href={crumb.href}>{crumb.label}</Link>
                                    </BreadcrumbLink>
                                ) : (
                                    <span>{crumb.label}</span>
                                )}
                            </BreadcrumbItem>
                        </Fragment>
                    )
                })}
            </BreadcrumbList>
        </Breadcrumb>
    )
}
