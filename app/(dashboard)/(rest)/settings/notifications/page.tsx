import type { Metadata } from "next"
import { NotificationSettings } from "@/features/notifications/components/notification-settings"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Notification settings" }

export default async function NotificationSettingsPage() {
  await requireAuth()
  return (
    // Saved to their account, so Pika asks first.
    <div data-pika="ask">
      <NotificationSettings />
    </div>
  )
}
