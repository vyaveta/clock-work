import type { Metadata } from "next"
import { SettingsView } from "@/features/settings/components/settings-view"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Settings" }

const Settings = async () => {
    await requireAuth()
    return <SettingsView />
}

export default Settings
