"use client"

import { Fragment } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import {
    Breadcrumb,
    BreadcrumbItem,
    BreadcrumbLink,
    BreadcrumbList,
    BreadcrumbPage,
    BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { cn } from "@/lib/utils"
import { useTRPC } from "@/trpc/client"
import { CAMPAIGN_PAGES, CAMPAIGNS } from "./campaigns"

type Crumb = { label: string; href?: string }

const SECTIONS: Record<string, Crumb> = {
    workflows: { label: "Workflows", href: "/workflows" },
    credentials: { label: "Credentials", href: "/credentials" },
    executions: { label: "Executions", href: "/executions" },
    // A folder in the sidebar, not a page of its own.
    campaigns: { label: "Campaigns" },
    admin: { label: "Admin", href: "/admin" },
    settings: { label: "Settings", href: "/settings" },
    profile: { label: "Profile", href: "/profile" },
}

/** The trail for a path, ending with the page you're on. */
function trailFor([section, second, third]: string[], credentialName?: string): Crumb[] {
    const root = SECTIONS[section]
    if (!root) return []
    switch (section) {
        case "credentials":
            if (!second) return [root]
            return [root, { label: second === "new" ? "New credential" : credentialName || "Credential" }]
        case "executions":
            return second ? [root, { label: "Run details" }] : [root]
        case "campaigns": {
            const campaign = CAMPAIGNS.find((item) => item.url === `/campaigns/${second}`)
            if (!campaign) return [root]
            const crumb = { label: campaign.title, href: campaign.url }
            const page = third ? CAMPAIGN_PAGES[`${campaign.url}/${third}`] : undefined
            return page ? [root, crumb, { label: page }] : [root, crumb]
        }
        default:
            return [root]
    }
}

/** Where you are, shown in the page header. On narrow screens only the current page is shown. */
export function AppBreadcrumbs() {
    const pathname = usePathname()
    const trpc = useTRPC()
    const parts = pathname.split("/").filter(Boolean)
    const credentialId = parts[0] === "credentials" && parts[1] && parts[1] !== "new" ? parts[1] : ""
    // The credential's page has already loaded it, so this only reads what's there and never fetches.
    const { data: credential } = useQuery({ ...trpc.credentials.getOne.queryOptions({ id: credentialId }), enabled: false })
    const trail = trailFor(parts, credential?.name)
    if (!trail.length) return null

    return (
        <Breadcrumb className="min-w-0">
            <BreadcrumbList className="flex-nowrap">
                {trail.map((crumb, index) => {
                    const current = index === trail.length - 1
                    return (
                        <Fragment key={`${index}-${crumb.label}`}>
                            {index > 0 && <BreadcrumbSeparator className="hidden md:block" />}
                            <BreadcrumbItem className={cn("min-w-0", !current && "hidden md:inline-flex")}>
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
