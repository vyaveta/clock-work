import type { Metadata } from "next"
import { AppearanceSettings } from "@/features/settings/components/appearance-settings"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Settings" }

export default async function AppearanceSettingsPage() {
  await requireAuth()
  return <AppearanceSettings />
}
