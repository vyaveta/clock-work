import type { Metadata } from "next"
import { ComputerSettings } from "@/features/computers/components/computer-settings"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Your computers" }

export default async function ComputerSettingsPage() {
  await requireAuth()
  return (
    // Saved to their account, so Pika asks first.
    <div data-pika="ask">
      <ComputerSettings />
    </div>
  )
}
