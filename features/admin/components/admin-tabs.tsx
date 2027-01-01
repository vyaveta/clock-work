"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { useOpenFeedbackCount } from "@/features/feedback/hooks/use-feedback"
import { useWaitingCount } from "@/features/waitlist/hooks/use-waitlist"
import { cn } from "@/lib/utils"

/** The pages of the admin panel. */
export function AdminTabs() {
    const pathname = usePathname()
    const { data: open } = useOpenFeedbackCount()
    const { data: waiting } = useWaitingCount()
    const tabs = [
        { href: "/admin", label: "Accounts" },
        { href: "/admin/waitlist", label: "Waiting list", count: waiting, counted: "waiting" },
        { href: "/admin/pages", label: "Pages" },
        { href: "/admin/payments", label: "Payments" },
        { href: "/admin/announcements", label: "What's new" },
        { href: "/admin/feedback", label: "Feedback", count: open, counted: "open" },
        { href: "/admin/api", label: "API" },
        { href: "/admin/documentation", label: "Documentation" },
    ]

    return (
        // The line under the tabs is on the wrapper, so the row can scroll sideways on a phone
        // (the tabs are wider than it) without clipping the active tab's underline.
        <div className="border-b">
            <nav aria-label="Admin pages" className="no-scrollbar relative -mb-px flex gap-1 overflow-x-auto">
                {tabs.map(({ href, label, count, counted }) => (
                    <Link
                        key={href}
                        href={href}
                        aria-current={pathname === href ? "page" : undefined}
                        className={cn(
                            "flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                            pathname === href ? "border-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                        )}
                    >
                        {label}
                        {!!count && <Badge variant="secondary">{count}<span className="sr-only"> {counted}</span></Badge>}
                    </Link>
                ))}
            </nav>
        </div>
    )
}
