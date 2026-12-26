import type { Metadata } from "next"
import { SettingsView } from "@/features/settings/components/settings-view"
import { focusOf } from "@/features/welcome/server/focus"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Settings" }

const Settings = async () => {
    const { user } = await requireAuth()
    return <SettingsView focus={await focusOf(user.id)} />
}

export default Settings
