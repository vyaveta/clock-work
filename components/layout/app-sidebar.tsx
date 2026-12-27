"use client"

import { useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { ChevronRightIcon } from "lucide-react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuBadge,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarMenuSub,
    SidebarMenuSubButton,
    SidebarMenuSubItem,
    SidebarRail,
    useSidebar,
} from "@/components/ui/sidebar"
import { useTRPC } from "@/trpc/client"
import { useUnreadCount } from "@/features/notifications/hooks/use-notifications"
import { unreadLabel } from "@/features/notifications/lib/copy"
import { homeOf, NO_FOCUS, type Focus } from "@/features/welcome/lib/focus"
import { ExecutionMeter } from "./execution-meter"
import { ADMIN, APPROVALS, BILLING, BROWSER, FEEDBACK, NOTIFICATIONS, PIKA, SETTINGS, type NavItem } from "./nav-items"
import { NavUser, type SidebarUser } from "./nav-user"
import { isFolder, openItem, showsRuns, sidebarFor, type NavFolder } from "./sidebar-lists"

/** Pages with something to look at: how many, and what they are. */
type Counts = Record<string, { many: number; what: string }>

/** On a phone the sidebar is a sheet over the page; following a link should close it. */
function useCloseOnPhone() {
    const { isMobile, setOpenMobile } = useSidebar()
    return () => {
        if (isMobile) setOpenMobile(false)
    }
}

/** A page's link, with how much is waiting there. Just a number: it never opens or announces anything by itself. */
function NavLink({ item, isOpen, counts }: { item: NavItem; isOpen: boolean; counts?: Counts }) {
    const close = useCloseOnPhone()
    const count = counts?.[item.url]
    return (
        <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip={count?.many ? `${item.title} (${count.many} ${count.what})` : item.title} isActive={isOpen}>
                <Link href={item.url} onClick={close}>
                    <item.icon />
                    <span>{item.title}</span>
                </Link>
            </SidebarMenuButton>
            {!!count?.many && (
                <SidebarMenuBadge className="bg-primary/12 text-primary">
                    {unreadLabel(count.many)}
                    <span className="sr-only"> {count.what}</span>
                </SidebarMenuBadge>
            )}
        </SidebarMenuItem>
    )
}

/** The count of one page inside a folder. */
function FolderCount({ count }: { count?: Counts[string] }) {
    if (!count?.many) return null
    return (
        <span className="ml-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md bg-primary/12 px-1 text-xs font-medium text-primary tabular-nums">
            {unreadLabel(count.many)}
            <span className="sr-only"> {count.what}</span>
        </span>
    )
}

/** Pages that unfold below their folder. Closed, it shows what is waiting in it, and that you are on one of its pages. */
function Folder({ folder, open, setOpen, current, counts }: {
    folder: NavFolder
    open: boolean
    setOpen: (open: boolean) => void
    current: NavItem | undefined
    counts: Counts
}) {
    const { state, isMobile } = useSidebar()
    const close = useCloseOnPhone()
    const { title, items } = folder
    const inside = !!current && items.includes(current)
    const waiting = items.map((item) => counts[item.url]).find((count) => count?.many)
    const tooltip = waiting ? `${title} (${waiting.many} ${waiting.what})` : title

    // Collapsed to icons, the folder can't unfold in place, so it opens a menu beside the sidebar.
    if (state === "collapsed" && !isMobile) {
        return (
            <SidebarMenuItem>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <SidebarMenuButton tooltip={tooltip} isActive={inside}>
                            <folder.icon />
                            <span>{title}</span>
                        </SidebarMenuButton>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent side="right" align="start" sideOffset={8} className="min-w-48 space-y-2">
                        <DropdownMenuLabel>{title}</DropdownMenuLabel>
                        {items.map((item) => (
                            <DropdownMenuItem key={item.url} asChild>
                                <Link href={item.url}>
                                    <item.icon />{item.title}
                                    <FolderCount count={counts[item.url]} />
                                </Link>
                            </DropdownMenuItem>
                        ))}
                    </DropdownMenuContent>
                </DropdownMenu>
            </SidebarMenuItem>
        )
    }

    return (
        <Collapsible asChild open={open} onOpenChange={setOpen} className="group/collapsible">
            <SidebarMenuItem>
                <CollapsibleTrigger asChild>
                    <SidebarMenuButton tooltip={tooltip} isActive={inside && !open}>
                        <folder.icon />
                        <span>{title}</span>
                        <span className="ml-auto flex items-center gap-1">
                            {!open && <FolderCount count={waiting} />}
                            <ChevronRightIcon className="size-4 text-muted-foreground transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                        </span>
                    </SidebarMenuButton>
                </CollapsibleTrigger>
                <CollapsibleContent>
                    <SidebarMenuSub>
                        {items.map((item) => (
                            <SidebarMenuSubItem key={item.url}>
                                <SidebarMenuSubButton asChild isActive={item === current}>
                                    <Link href={item.url} onClick={close}>
                                        <item.icon />
                                        <span>{item.title}</span>
                                        <FolderCount count={counts[item.url]} />
                                    </Link>
                                </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                        ))}
                    </SidebarMenuSub>
                </CollapsibleContent>
            </SidebarMenuItem>
        </Collapsible>
    )
}

/**
 * The menu beside every page. What leads it follows what someone uses the app for (`focus`, null when they haven't
 * been asked); the lists are in sidebar-lists.ts.
 */
export const AppSidebar = ({ isAdmin = false, user, focus }: { isAdmin?: boolean; user: SidebarUser | null; focus: Focus | null }) => {
    const pathname = usePathname()
    const tab = useSearchParams().get("tab")
    const close = useCloseOnPhone()
    const trpc = useTRPC()
    const signedIn = user !== null
    const { data: waiting = 0 } = useQuery(trpc.approvals.pendingCount.queryOptions(undefined, { enabled: signedIn, refetchInterval: 30_000 }))
    const { data: unread = 0 } = useUnreadCount(signedIn)
    // Kept here, as on a phone the sidebar itself is gone while it is closed.
    const [unfolded, setUnfolded] = useState<Record<string, boolean>>({})

    const { tagline, groups } = sidebarFor(focus ?? NO_FOCUS)
    const always = [ADMIN, BROWSER, PIKA, NOTIFICATIONS, BILLING, FEEDBACK, SETTINGS]
    const current = openItem([...groups.flatMap(({ entries }) => entries.flatMap((entry) => (isFolder(entry) ? entry.items : entry))), ...always], pathname, tab)
    const counts: Counts = {
        [APPROVALS.url]: { many: waiting, what: "waiting" },
        [NOTIFICATIONS.url]: { many: unread, what: "unread" },
    }
    const link = (item: NavItem) => <NavLink key={item.url} item={item} isOpen={item === current} counts={counts} />

    return (
        <Sidebar collapsible="icon">
            <SidebarHeader>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton size="lg" asChild tooltip="Clock Work">
                            <Link href={homeOf(focus)} onClick={close}>
                                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-accent/70">
                                    <Image src="/logos/logo-mark.svg" alt="" width={22} height={20} priority />
                                </span>
                                <span className="grid min-w-0 flex-1 leading-tight">
                                    <span className="truncate font-semibold tracking-tight">Clock Work</span>
                                    <span className="truncate text-xs text-muted-foreground">{tagline}</span>
                                </span>
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>

            <SidebarContent>
                {groups.map(({ label, entries }, index) => (
                    <SidebarGroup key={label ?? index}>
                        {label && <SidebarGroupLabel>{label}</SidebarGroupLabel>}
                        <SidebarMenu className="space-y-2">
                            {entries.map((entry) => isFolder(entry) ? (
                                <Folder
                                    key={entry.title}
                                    folder={entry}
                                    open={unfolded[entry.title] ?? entry.isOpen}
                                    setOpen={(open) => setUnfolded((all) => ({ ...all, [entry.title]: open }))}
                                    current={current}
                                    counts={counts}
                                />
                            ) : link(entry))}
                        </SidebarMenu>
                    </SidebarGroup>
                ))}

                {/* Only admins see this; the page checks too. */}
                {isAdmin && (
                    <SidebarGroup>
                        <SidebarGroupLabel>Admin</SidebarGroupLabel>
                        <SidebarMenu className="space-y-1">{[ADMIN, BROWSER].map(link)}</SidebarMenu>
                    </SidebarGroup>
                )}

                <SidebarGroup className="mt-auto">
                    <SidebarMenu className="space-y-1">
                        {[PIKA, NOTIFICATIONS, BILLING, FEEDBACK, SETTINGS].map(link)}
                    </SidebarMenu>
                </SidebarGroup>
            </SidebarContent>

            {user && (
                <SidebarFooter className="border-t border-sidebar-border">
                    {/* How many runs are left says nothing to someone who came for something else. */}
                    {showsRuns(groups) && <ExecutionMeter signedIn onNavigate={close} />}
                    <NavUser user={user} isAdmin={isAdmin} />
                    <p className="px-2 text-[11px] text-sidebar-foreground/60 group-data-[collapsible=icon]:hidden">
                        <Link href="/privacy" className="hover:underline">Privacy</Link>
                        {" · "}
                        <Link href="/terms" className="hover:underline">Terms</Link>
                    </p>
                </SidebarFooter>
            )}
            <SidebarRail />
        </Sidebar>
    )
}
