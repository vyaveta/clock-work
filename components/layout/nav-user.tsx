"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMutation } from "@tanstack/react-query"
import { useTheme } from "next-themes"
import {
    ChevronsUpDownIcon,
    LaptopIcon,
    LogOutIcon,
    MoonIcon,
    PanelLeftIcon,
    Settings2Icon,
    SunIcon,
    SunMoonIcon,
    UserRoundIcon,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar"
import { UserAvatar } from "@/components/user-avatar"
import { authClient } from "@/lib/auth-client"
import { useTRPC } from "@/trpc/client"
import { leaveGuarded } from "@/features/editor/lib/leave-guard"
import { forgetThisDevice } from "@/features/notifications/lib/push-client"

export type SidebarUser = { name: string; email: string; image: string | null }

const THEMES = [
    { value: "light", label: "Light", icon: SunIcon },
    { value: "dark", label: "Dark", icon: MoonIcon },
    { value: "system", label: "System", icon: LaptopIcon },
]

function Identity({ user, badge }: { user: SidebarUser; badge?: React.ReactNode }) {
    return (
        <>
            <UserAvatar name={user.name} image={user.image} className="size-8 rounded-lg after:rounded-lg" fallbackClassName="rounded-lg" />
            <span className="grid min-w-0 flex-1 text-left text-sm leading-tight">
                <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-medium">{user.name}</span>
                    {badge}
                </span>
                <span className="truncate text-xs text-muted-foreground">{user.email}</span>
            </span>
        </>
    )
}

/** The signed-in person at the foot of the sidebar, with their account menu. */
export function NavUser({ user, isAdmin }: { user: SidebarUser; isAdmin: boolean }) {
    const router = useRouter()
    const { isMobile, setOpenMobile } = useSidebar()
    const { theme, setTheme } = useTheme()
    const [signingOut, setSigningOut] = useState(false)
    const trpc = useTRPC()
    const unsubscribeDevice = useMutation(trpc.notifications.unsubscribe.mutationOptions())

    const closeOnPhone = () => {
        if (isMobile) setOpenMobile(false)
    }

    const signOut = async () => {
        setSigningOut(true)
        // A browser must not keep showing this account's push notifications once it is signed out. This
        // forgets the browser's push address (the account is still signed in, so the server accepts that),
        // and it never holds up signing out for more than a moment.
        await forgetThisDevice((endpoint) => unsubscribeDevice.mutateAsync({ endpoint }))
        const { error } = await authClient.signOut()
        if (error) {
            setSigningOut(false)
            return
        }
        router.push("/signin")
        router.refresh()
    }

    return (
        <SidebarMenu>
            <SidebarMenuItem>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <SidebarMenuButton
                            size="lg"
                            tooltip={user.name}
                            className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                        >
                            <Identity user={user} />
                            <ChevronsUpDownIcon className="ml-auto text-muted-foreground" />
                        </SidebarMenuButton>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        side={isMobile ? "bottom" : "right"}
                        align="end"
                        sideOffset={8}
                        className="w-(--radix-dropdown-menu-trigger-width) min-w-64"
                    >
                        <DropdownMenuLabel className="p-0 font-normal">
                            <div className="flex items-center gap-2 px-1 py-1.5">
                                <Identity
                                    user={user}
                                    badge={isAdmin && <Badge variant="secondary" className="h-4.5 shrink-0 px-1.5 text-[0.65rem]">Admin</Badge>}
                                />
                            </div>
                        </DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <DropdownMenuGroup>
                            <DropdownMenuItem asChild>
                                <Link href="/profile" onClick={closeOnPhone}><UserRoundIcon />Profile</Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                                <Link href="/settings" onClick={closeOnPhone}><Settings2Icon />Settings</Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                                <Link href="/settings/sidebar" onClick={closeOnPhone}><PanelLeftIcon />Customise sidebar</Link>
                            </DropdownMenuItem>
                            <DropdownMenuSub>
                                <DropdownMenuSubTrigger><SunMoonIcon />Theme</DropdownMenuSubTrigger>
                                <DropdownMenuSubContent>
                                    <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
                                        {THEMES.map((option) => (
                                            <DropdownMenuRadioItem key={option.value} value={option.value}>
                                                <option.icon />{option.label}
                                            </DropdownMenuRadioItem>
                                        ))}
                                    </DropdownMenuRadioGroup>
                                </DropdownMenuSubContent>
                            </DropdownMenuSub>
                        </DropdownMenuGroup>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            disabled={signingOut}
                            onSelect={(event) => {
                                // A workflow with unsaved changes asks first; the menu closes for its dialog.
                                if (leaveGuarded(signOut)) return
                                // Stays open, showing progress, until the sign-in page loads.
                                event.preventDefault()
                                signOut()
                            }}
                        >
                            <LogOutIcon />{signingOut ? "Signing out…" : "Sign out"}
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </SidebarMenuItem>
        </SidebarMenu>
    )
}
