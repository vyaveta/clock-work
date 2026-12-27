import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { PlanView } from "@/features/learning/components/plan-view"
import { addDays, localDay } from "@/features/learning/lib/dates"
import { findPlan, listActivity } from "@/features/learning/server/store"
import { requirePage } from "@/lib/page-access"

export const metadata: Metadata = { title: "Learning plan" }

export default async function LearningPlanPage({
  params,
}: {
  params: Promise<{ planId: string }>
}) {
  const session = await requirePage("/campaigns/learning")
  const { planId } = await params
  const [plan, activity] = await Promise.all([
    findPlan(session.user.id, planId),
    listActivity(session.user.id, addDays(localDay(), -400)),
  ])
  if (!plan) notFound()
  return (
    <PlanView key={plan.id} initialPlan={plan} initialActivity={activity} />
  )
}
