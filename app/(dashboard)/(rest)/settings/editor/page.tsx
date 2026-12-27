import type { Metadata } from "next"
import { EditorSettings } from "@/features/settings/components/editor-settings"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Workflow editor settings" }

export default async function EditorSettingsPage() {
  await requireAuth()
  return <EditorSettings />
}
