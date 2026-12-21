"use client"

import { useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import {
    BellIcon,
    ChevronRightIcon,
    CompassIcon,
    CreditCardIcon,
    HistoryIcon,
    ImagesIcon,
    KeyRoundIcon,
    MailIcon,
    MegaphoneIcon,
    MessageSquarePlusIcon,
    Settings2Icon,
    ShieldCheckIcon,
    UserCheckIcon,
    WorkflowIcon,
    type LucideIcon,
} from "lucide-react"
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
import { CAMPAIGNS } from "./campaigns"
import { ExecutionMeter } from "./execution-meter"
import { NavUser, type SidebarUser } from "./nav-user"

/** `also`: other sections that count as this item, for pages reached from it. */
type NavItem = { title: string; url: string; icon: LucideIcon; also?: string[] }

const workspace: NavItem[] = [
    { title: "Workflows", url: "/workflows", icon: WorkflowIcon },
    { title: "Credentials", url: "/credentials", icon: KeyRoundIcon },
    { title: "Assets", url: "/assets", icon: ImagesIcon },
    { title: "Executions", url: "/executions", icon: HistoryIcon },
    { title: "Sent emails", url: "/emails", icon: MailIcon },
]

const approvals: NavItem = { title: "Approvals", url: "/approvals", icon: UserCheckIcon }

// People's profiles are opened from their workflows in Explore.
const explore: NavItem = { title: "Explore", url: "/explore", icon: CompassIcon, also: ["/people"] }
const admin: NavItem = { title: "Admin panel", url: "/admin", icon: ShieldCheckIcon }
const notifications: NavItem = { title: "Notifications", url: "/notifications", icon: BellIcon }
const billing: NavItem = { title: "Billing", url: "/billing", icon: CreditCardIcon }
const feedback: NavItem = { title: "Feedback", url: "/feedback", icon: MessageSquarePlusIcon }
const settings: NavItem = { title: "Settings", url: "/settings", icon: Settings2Icon }

const isActive = (pathname: string, item: string | NavItem) =>
    (typeof item === "string" ? [item] : [item.url, ...(item.also ?? [])])
        .some((url) => pathname === url || pathname.startsWith(`${url}/`))

/** On a phone the sidebar is a sheet over the page; following a link should close it. */
function useCloseOnPhone() {
    const { isMobile, setOpenMobile } = useSidebar()
    return () => {
        if (isMobile) setOpenMobile(false)
    }
}

function NavLink({ item, pathname }: { item: NavItem; pathname: string }) {
    const close = useCloseOnPhone()
    return (
        <SidebarMenuItem className="">
            <SidebarMenuButton asChild tooltip={item.title} isActive={isActive(pathname, item)}>
                <Link href={item.url} onClick={close}>
                    <item.icon />
                    <span>{item.title}</span>
                </Link>
            </SidebarMenuButton>
        </SidebarMenuItem>
    )
}

/** The Approvals link, with how many requests are waiting for an answer. */
function ApprovalsLink({ pathname, signedIn }: { pathname: string; signedIn: boolean }) {
    const trpc = useTRPC()
    const close = useCloseOnPhone()
    const { data: waiting = 0 } = useQuery(trpc.approvals.pendingCount.queryOptions(undefined, { enabled: signedIn, refetchInterval: 30_000 }))

    return (
        <SidebarMenuItem>
            <SidebarMenuButton
                asChild
                tooltip={waiting ? `${approvals.title} (${waiting} waiting)` : approvals.title}
                isActive={isActive(pathname, approvals)}
            >
                <Link href={approvals.url} onClick={close}>
                    <approvals.icon />
                    <span>{approvals.title}</span>
                </Link>
            </SidebarMenuButton>
            {waiting > 0 && (
                <SidebarMenuBadge className="bg-primary/12 text-primary">
                    {waiting > 99 ? "99+" : waiting}
                    <span className="sr-only"> waiting</span>
                </SidebarMenuBadge>
            )}
        </SidebarMenuItem>
    )
}

/** The Notifications link, with how many are unread. Just a number: it never opens or announces anything by itself. */
function NotificationsLink({ pathname, signedIn }: { pathname: string; signedIn: boolean }) {
    const close = useCloseOnPhone()
    const { data: unread = 0 } = useUnreadCount(signedIn)

    return (
        <SidebarMenuItem>
            <SidebarMenuButton
                asChild
                tooltip={unread ? `${notifications.title} (${unread} unread)` : notifications.title}
                isActive={isActive(pathname, notifications)}
            >
                <Link href={notifications.url} onClick={close}>
                    <notifications.icon />
                    <span>{notifications.title}</span>
                </Link>
            </SidebarMenuButton>
            {unread > 0 && (
                <SidebarMenuBadge className="bg-primary/12 text-primary">
                    {unreadLabel(unread)}
                    <span className="sr-only"> unread</span>
                </SidebarMenuBadge>
            )}
        </SidebarMenuItem>
    )
}

function CampaignsFolder({ pathname }: { pathname: string }) {
    const { state, isMobile } = useSidebar()
    const close = useCloseOnPhone()
    const [open, setOpen] = useState(true)
    const inside = CAMPAIGNS.some((campaign) => isActive(pathname, campaign.url))

    // Collapsed to icons, the folder can't unfold in place, so it opens a menu beside the sidebar.
    if (state === "collapsed" && !isMobile) {
        return (
            <SidebarMenuItem>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <SidebarMenuButton tooltip="Campaigns" isActive={inside}>
                            <MegaphoneIcon />
                            <span>Campaigns</span>
                        </SidebarMenuButton>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent side="right" align="start" sideOffset={8} className="min-w-48 space-y-2">
                        <DropdownMenuLabel>Campaigns</DropdownMenuLabel>
                        {CAMPAIGNS.map((campaign) => (
                            <DropdownMenuItem key={campaign.url} asChild className="">
                                <Link href={campaign.url}><campaign.icon />{campaign.title}</Link>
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
                    {/* A closed folder still shows that you're on one of its pages. */}
                    <SidebarMenuButton tooltip="Campaigns" isActive={inside && !open}>
                        <MegaphoneIcon />
                        <span>Campaigns</span>
                        <ChevronRightIcon className="ml-auto text-muted-foreground transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                    </SidebarMenuButton>
                </CollapsibleTrigger>
                <CollapsibleContent>
                    <SidebarMenuSub>
                        {CAMPAIGNS.map((campaign) => (
                            <SidebarMenuSubItem key={campaign.url}>
                                <SidebarMenuSubButton asChild isActive={isActive(pathname, campaign.url)}>
                                    <Link href={campaign.url} onClick={close}>
                                        <campaign.icon />
                                        <span>{campaign.title}</span>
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

export const AppSidebar = ({ isAdmin = false, user }: { isAdmin?: boolean; user: SidebarUser | null }) => {
    const pathname = usePathname()
    const close = useCloseOnPhone()

    return (
        <Sidebar collapsible="icon">
            <SidebarHeader>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton size="lg" asChild tooltip="Clock Work">
                            <Link href="/workflows" onClick={close}>
                                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-accent/70">
                                    <Image src="/logos/logo-mark.svg" alt="" width={22} height={20} priority />
                                </span>
                                <span className="grid min-w-0 flex-1 leading-tight">
                                    <span className="truncate font-semibold tracking-tight">Clock Work</span>
                                    <span className="truncate text-xs text-muted-foreground">Workflow automation</span>
                                </span>
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>

            <SidebarContent>
                <SidebarGroup>
                    <SidebarGroupLabel>Workspace</SidebarGroupLabel>
                    <SidebarMenu className="space-y-2">
                        {workspace.map((item) => <NavLink key={item.url} item={item} pathname={pathname} />)}
                        <ApprovalsLink pathname={pathname} signedIn={user !== null} />
                        <CampaignsFolder pathname={pathname} />
                    </SidebarMenu>
                </SidebarGroup>

                <SidebarGroup>
                    <SidebarGroupLabel>Community</SidebarGroupLabel>
                    <SidebarMenu>
                        <NavLink item={explore} pathname={pathname} />
                    </SidebarMenu>
                </SidebarGroup>

                {/* Only admins see this; the page checks too. */}
                {isAdmin && (
                    <SidebarGroup>
                        <SidebarGroupLabel>Admin</SidebarGroupLabel>
                        <SidebarMenu>
                            <NavLink item={admin} pathname={pathname} />
                        </SidebarMenu>
                    </SidebarGroup>
                )}

                <SidebarGroup className="mt-auto">
                    <SidebarMenu className="space-y-1">
                        <NotificationsLink pathname={pathname} signedIn={user !== null} />
                        <NavLink item={billing} pathname={pathname} />
                        <NavLink item={feedback} pathname={pathname} />
                        <NavLink item={settings} pathname={pathname} />
                    </SidebarMenu>
                </SidebarGroup>
            </SidebarContent>

            {user && (
                <SidebarFooter className="border-t border-sidebar-border">
                    <ExecutionMeter signedIn onNavigate={close} />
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
