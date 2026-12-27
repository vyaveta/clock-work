import { cookies } from "next/headers"
import { AppSidebar } from "@/components/layout/app-sidebar"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { MediaDock } from "@/features/media/components/media-dock"
import { PikaDock } from "@/features/pika/components/pika-dock"
import { SidebarViewProvider } from "@/features/sidebar/components/sidebar-context"
import { sidebarOf, SIGNED_OUT } from "@/features/sidebar/server/sidebar"
import { isHidden } from "@/features/sidebar/lib/hidden"
import { getSession } from "@/lib/auth-utils"

const Layout = async ({ children }: { children: React.ReactNode }) => {
    // Pages check the session themselves; here it fills the account menu and decides whether the Admin link shows.
    const [session, cookieStore] = await Promise.all([getSession(), cookies()])
    // Their own sidebar, or the template for what they use the app for, without the pages an admin hid from them.
    const view = session ? await sidebarOf(session.user.id) : SIGNED_OUT
    const { isAdmin: admin, hidden, home } = view
    // Hiding its page turns the assistant off.
    const hasPika = !!session && (admin || !isHidden("/pika", hidden))
    const user = session ? { name: session.user.name, email: session.user.email, image: session.user.image ?? null } : null
    // The sidebar saves whether it was collapsed in this cookie; reading it here keeps it that way after a reload.
    const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false"

    return (
        <SidebarProvider defaultOpen={defaultOpen}>
            <SidebarViewProvider view={view}>
                <AppSidebar user={user} />
                <SidebarInset className="min-w-0 bg-accent/20">
                    {children}
                </SidebarInset>
            </SidebarViewProvider>
            {/* Outside the pages, so a video or music carries on while they change. */}
            <MediaDock />
            {hasPika && <PikaDock userId={session.user.id} isAdmin={admin} home={home} hidden={admin ? [] : hidden} />}
        </SidebarProvider>
    )
}

export default Layout
