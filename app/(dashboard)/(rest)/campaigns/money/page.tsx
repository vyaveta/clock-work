import type { Metadata } from "next"
import { MoneyHome } from "@/features/money/components/money-home"
import { moneyOverview } from "@/features/money/server/home"
import { requirePage } from "@/lib/page-access"

export const metadata: Metadata = { title: "Money" }

export default async function MoneyPage() {
  const session = await requirePage("/campaigns/money")
  return (
    <MoneyHome initial={await moneyOverview(session.user.id)} page="money" />
  )
}
