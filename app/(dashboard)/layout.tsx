import { cookies } from "next/headers"
import { AppSidebar } from "@/components/layout/app-sidebar"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { MediaDock } from "@/features/media/components/media-dock"
import { PikaDock } from "@/features/pika/components/pika-dock"
import { homeOf } from "@/features/welcome/lib/focus"
import { focusOf } from "@/features/welcome/server/focus"
import { isAdmin } from "@/lib/account-policy"
import { getSession } from "@/lib/auth-utils"

const Layout = async ({ children }: { children: React.ReactNode }) => {
    // Pages check the session themselves; here it fills the account menu and decides whether the Admin link shows.
    const [session, cookieStore] = await Promise.all([getSession(), cookies()])
    // What they use the app for decides which pages lead the sidebar.
    const [admin, focus] = session ? await Promise.all([isAdmin(session.user.id), focusOf(session.user.id)]) : [false, null]
    const user = session ? { name: session.user.name, email: session.user.email, image: session.user.image ?? null } : null
    // The sidebar saves whether it was collapsed in this cookie; reading it here keeps it that way after a reload.
    const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false"

    return (
        <SidebarProvider defaultOpen={defaultOpen}>
            <AppSidebar isAdmin={admin} user={user} focus={focus} />
            <SidebarInset className="min-w-0 bg-accent/20">
                {children}
            </SidebarInset>
            {/* Outside the pages, so a video or music carries on while they change. */}
            <MediaDock />
            {session && <PikaDock userId={session.user.id} isAdmin={admin} home={homeOf(focus)} />}
        </SidebarProvider>
    )
}

export default Layout
