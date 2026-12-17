import type { Metadata } from "next"
import { NotificationsView } from "@/features/notifications/components/notifications-view"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Notifications" }

const NotificationsPage = async () => {
    await requireAuth()
    // The list is loaded in the browser, where it is kept up to date while the page is open.
    return <NotificationsView />
}

export default NotificationsPage
