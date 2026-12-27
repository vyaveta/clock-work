import type { Metadata } from "next"
import { CustomiseSidebar } from "@/features/sidebar/components/customise"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Sidebar settings" }

export default async function CustomiseSidebarPage() {
  await requireAuth()
  return (
    // Saved to their account, so Pika asks first.
    <div data-pika="ask">
      <CustomiseSidebar />
    </div>
  )
}
