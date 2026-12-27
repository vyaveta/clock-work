"use client"

import { useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { ChevronRightIcon, EyeOffIcon, FolderIcon, FolderPlusIcon } from "lucide-react"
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
    SidebarRail,
    useSidebar,
} from "@/components/ui/sidebar"
import { useTRPC } from "@/trpc/client"
import { useUnreadCount } from "@/features/notifications/hooks/use-notifications"
import { unreadLabel } from "@/features/notifications/lib/copy"
import { NewFolderDialog } from "@/features/sidebar/components/new-folder"
import { useHiddenPage, usePageOpen, useSidebarView } from "@/features/sidebar/components/sidebar-context"
import { FOOT, groupsOf, itemFor, MAX_SECTIONS, placeOf } from "@/features/sidebar/lib/layout"
import { NO_FOCUS } from "@/features/welcome/lib/focus"
import { cn } from "@/lib/utils"
import { ExecutionMeter } from "./execution-meter"
import { APPROVALS, NOTIFICATIONS, type NavItem } from "./nav-items"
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

/** For an admin: nobody else can open this page. */
function HiddenSign({ item }: { item: NavItem }) {
    if (!useHiddenPage(item.url)) return null
    return (
        <>
            <EyeOffIcon aria-hidden className="size-3.5! text-amber-600! dark:text-amber-400!" />
            <span className="sr-only">(hidden from users)</span>
        </>
    )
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
                    <HiddenSign item={item} />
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

/**
 * Closed, a folder is a row like any page, and shows what is waiting in it and that you are on one of its pages. Open,
 * it steps back: a small heading, with its pages below it as wide as every other.
 */
function Folder({ folder, open, setOpen, current, counts }: {
    folder: NavFolder
    open: boolean
    setOpen: (open: boolean) => void
    current: NavItem | undefined
    counts: Counts
}) {
    const { state, isMobile } = useSidebar()
    const { title, items } = folder
    const inside = items.some((item) => item.url === current?.url)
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
                                    <HiddenSign item={item} />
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
        <Collapsible asChild open={open} onOpenChange={setOpen}>
            <SidebarMenuItem className={cn(open && "pt-2 pb-1 first:pt-0")}>
                <CollapsibleTrigger asChild>
                    {/* The same button either way, so it keeps the focus when it changes. */}
                    <SidebarMenuButton
                        size={open ? "sm" : "default"}
                        tooltip={tooltip}
                        isActive={inside && !open}
                        className={cn(open && "font-medium text-sidebar-foreground/70")}
                    >
                        {!open && <FolderIcon className="fill-current/15" />}
                        <span className="truncate">{title}</span>
                        <span className="ml-auto flex shrink-0 items-center gap-1">
                            {!open && <FolderCount count={waiting} />}
                            <ChevronRightIcon className={cn("text-muted-foreground transition-transform duration-200", open ? "size-3.5! rotate-90" : "size-4")} />
                        </span>
                    </SidebarMenuButton>
                </CollapsibleTrigger>
                <CollapsibleContent>
                    <SidebarMenu className="space-y-1" aria-label={title}>
                        {items.map((item) => <NavLink key={item.url} item={item} isOpen={item.url === current?.url} counts={counts} />)}
                    </SidebarMenu>
                </CollapsibleContent>
            </SidebarMenuItem>
        </Collapsible>
    )
}

/**
 * The menu beside every page: someone's favourites, and then the pages as they arranged them (features/sidebar). Until
 * they do, that is the template for what they use the app for, from sidebar-lists.ts.
 */
export const AppSidebar = ({ user }: { user: SidebarUser | null }) => {
    const { focus, layout, isAdmin, home } = useSidebarView()
    const isOpen = usePageOpen()
    const pathname = usePathname()
    const tab = useSearchParams().get("tab")
    const close = useCloseOnPhone()
    const trpc = useTRPC()
    const signedIn = user !== null
    const { data: waiting = 0 } = useQuery(trpc.approvals.pendingCount.queryOptions(undefined, { enabled: signedIn && isOpen(APPROVALS.url), refetchInterval: 30_000 }))
    const { data: unread = 0 } = useUnreadCount(signedIn && isOpen(NOTIFICATIONS.url))
    // Kept here, as on a phone the sidebar itself is gone while it is closed.
    const [unfolded, setUnfolded] = useState<Record<string, boolean>>({})
    const [isMaking, setIsMaking] = useState(false)

    const { tagline } = sidebarFor(focus ?? NO_FOCUS)
    const groups = groupsOf(layout)
    // Called what they call them, also where they are not in the sidebar otherwise.
    const favourites = layout.favourites.map((page) => itemFor(placeOf(layout, page)?.item ?? { page }))
    const current = openItem([...favourites, ...groups.flatMap(({ entries }) => entries.flatMap((entry) => (isFolder(entry) ? entry.items : entry)))], pathname, tab)
    const counts: Counts = {
        [APPROVALS.url]: { many: waiting, what: "waiting" },
        [NOTIFICATIONS.url]: { many: unread, what: "unread" },
    }
    // Pika and Settings, until someone moves them.
    const foot = groups.at(-1)?.id === FOOT ? groups.at(-1) : undefined
    const link = (item: NavItem) => <NavLink key={item.url} item={item} isOpen={item.url === current?.url} counts={counts} />

    const draw = (entry: NavItem | NavFolder) => isFolder(entry) ? (
        <Folder
            key={entry.id}
            folder={entry}
            open={unfolded[entry.id] ?? entry.isOpen}
            setOpen={(open) => setUnfolded((all) => ({ ...all, [entry.id]: open }))}
            current={current}
            counts={counts}
        />
    ) : link(entry)

    return (
        <Sidebar collapsible="icon">
            <SidebarHeader>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton size="lg" asChild tooltip="Clock Work">
                            <Link href={home} onClick={close}>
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

            {/* Folded to icons it scrolls too, so nothing is out of reach on a low screen. */}
            <SidebarContent className="group-data-[collapsible=icon]:overflow-x-hidden group-data-[collapsible=icon]:overflow-y-auto">
                {favourites.length > 0 && (
                    <SidebarGroup>
                        <SidebarGroupLabel>Favourites</SidebarGroupLabel>
                        <SidebarMenu className="space-y-1">{favourites.map(link)}</SidebarMenu>
                    </SidebarGroup>
                )}

                {groups.filter((group) => group !== foot).map(({ id, label, entries }) => (
                    <SidebarGroup key={id}>
                        {label && <SidebarGroupLabel>{label}</SidebarGroupLabel>}
                        <SidebarMenu className="space-y-1">{entries.map(draw)}</SidebarMenu>
                    </SidebarGroup>
                ))}

                {signedIn && layout.sections.length < MAX_SECTIONS && (
                    <SidebarGroup className="pt-0 group-data-[collapsible=icon]:hidden">
                        <SidebarMenu>
                            <SidebarMenuItem>
                                <SidebarMenuButton id="sidebar-new-folder" size="sm" onClick={() => setIsMaking(true)} className="text-sidebar-foreground/70">
                                    <FolderPlusIcon />
                                    <span>New folder</span>
                                </SidebarMenuButton>
                            </SidebarMenuItem>
                        </SidebarMenu>
                        <NewFolderDialog open={isMaking} onClose={() => setIsMaking(false)} returnTo="sidebar-new-folder" />
                    </SidebarGroup>
                )}

                {/* Under everything else, and at the bottom while there is room. It scrolls with the rest, so on a
                    small screen it takes nothing away from the pages. */}
                <div className="mt-auto">
                    {/* How many runs are left says nothing to someone who came for something else. */}
                    {signedIn && showsRuns(groups) && isOpen("/executions") && (
                        <div className="px-2 pt-2 empty:hidden"><ExecutionMeter signedIn onNavigate={close} /></div>
                    )}
                    {foot && (
                        <SidebarGroup>
                            <SidebarMenu className="space-y-1">{foot.entries.map(draw)}</SidebarMenu>
                        </SidebarGroup>
                    )}
                    {signedIn && (
                        <p className="px-4 pt-1 pb-6 text-[11px] text-sidebar-foreground/60 group-data-[collapsible=icon]:hidden">
                            {/* Always here, and in the menu below: whatever they put away, they can bring it back. */}
                            <Link href="/settings/sidebar" onClick={close} className="hover:underline">Customise sidebar</Link>
                            {" · "}
                            <Link href="/privacy" className="hover:underline">Privacy</Link>
                            {" · "}
                            <Link href="/terms" className="hover:underline">Terms</Link>
                        </p>
                    )}
                </div>
            </SidebarContent>

            {user && (
                // Only their name stays in sight. The list fades out above it, which shows that it goes on.
                <SidebarFooter className="relative before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-6 before:bg-linear-to-t before:from-sidebar before:to-transparent">
                    <NavUser user={user} isAdmin={isAdmin} />
                </SidebarFooter>
            )}
            <SidebarRail />
        </Sidebar>
    )
}
