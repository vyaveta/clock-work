import type { Metadata } from "next"
import { QuestsHome } from "@/features/quests/components/quests-home"
import { questsOverview } from "@/features/quests/server/overview"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Life Quests" }

export default async function LifeQuestsPage() {
  const session = await requireAuth()
  return <QuestsHome initial={await questsOverview(session.user.id)} />
}
