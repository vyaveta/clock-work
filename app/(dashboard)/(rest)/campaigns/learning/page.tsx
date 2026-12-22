import type { Metadata } from "next"
import { LearningHome } from "@/features/learning/components/learning-home"
import { addDays, localDay } from "@/features/learning/lib/dates"
import { listOverviews } from "@/features/learning/server/service"
import { listActivity } from "@/features/learning/server/store"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Learning campaign" }

export default async function LearningCampaignPage() {
  const session = await requireAuth()
  const [plans, activity] = await Promise.all([
    listOverviews(session.user.id),
    listActivity(session.user.id, addDays(localDay(), -400)),
  ])
  return <LearningHome initialPlans={plans} initialActivity={activity} />
}
