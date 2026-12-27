"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
    ArrowUpRightIcon,
    BellIcon,
    KeyboardIcon,
    LaptopIcon,
    PaletteIcon,
    PanelLeftIcon,
    WorkflowIcon,
    type LucideIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { usePageOpen } from "@/features/sidebar/components/sidebar-context"
import { SETTINGS_PARTS } from "../parts"

type Part = (typeof SETTINGS_PARTS)[number]

const ICONS: Record<Part["href"], LucideIcon> = {
    "/settings": PaletteIcon,
    "/settings/sidebar": PanelLeftIcon,
    "/settings/shortcuts": KeyboardIcon,
    "/settings/notifications": BellIcon,
    "/settings/editor": WorkflowIcon,
    "/settings/computers": LaptopIcon,
}
const GROUPS = [...new Set(SETTINGS_PARTS.map(({ group }) => group))]

/** Settings that are on a page of their own. */
const ELSEWHERE = [
    { href: "/profile", label: "Name, photo and password" },
    { href: "/billing", label: "Plan and payments" },
    { href: "/credentials", label: "Keys and connections" },
    { href: "/pika", label: "Pika's voice and AI" },
]

/** Around every part of Settings: its title, and the menu beside it (above it on a phone). */
export function SettingsShell({ children }: { children: React.ReactNode }) {
    const pathname = usePathname()
    const isOpen = usePageOpen()
    const elsewhere = ELSEWHERE.filter(({ href }) => isOpen(href))
    // The editor's settings are no use to someone who can't open it.
    const parts = SETTINGS_PARTS.filter(({ href }) => href !== "/settings/editor" || isOpen("/workflows"))

    return (
        <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <header>
                <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Settings</h1>
                <p className="mt-1 text-sm text-muted-foreground">Changes apply at once.</p>
            </header>
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
                <nav aria-label="Settings" className="flex flex-wrap gap-1 lg:sticky lg:top-6 lg:flex-col lg:gap-5">
                    {GROUPS.map((group) => (
                        // On a phone the groups flow together into one row of buttons.
                        <div key={group} className="contents lg:block">
                            <p className="mb-1 hidden px-3 text-xs font-medium text-muted-foreground lg:block">{group}</p>
                            <ul className="contents lg:block lg:space-y-0.5">
                                {parts.filter((part) => part.group === group).map(({ href, label }) => {
                                    const Icon = ICONS[href]
                                    const isCurrent = pathname === href
                                    return (
                                        <li key={href}>
                                            <Link
                                                href={href}
                                                aria-current={isCurrent ? "page" : undefined}
                                                className={cn(
                                                    "flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                                                    "border lg:border-transparent",
                                                    isCurrent ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground",
                                                )}
                                            >
                                                <Icon aria-hidden className="size-4 shrink-0" />
                                                {label}
                                            </Link>
                                        </li>
                                    )
                                })}
                            </ul>
                        </div>
                    ))}
                </nav>
                <div className="min-w-0 space-y-6">
                    {children}
                    <section aria-labelledby="settings-elsewhere" className="rounded-xl border border-dashed px-5 py-4">
                        <h2 id="settings-elsewhere" className="text-sm font-medium">Looking for something else?</h2>
                        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
                            {elsewhere.map(({ href, label }) => (
                                <li key={href}>
                                    <Link href={href} className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">
                                        {label}<ArrowUpRightIcon aria-hidden className="size-3.5" />
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </section>
                </div>
            </div>
        </div>
    )
}
