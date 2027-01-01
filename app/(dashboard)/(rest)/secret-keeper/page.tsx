import type { Metadata } from "next"
import { KeeperHome } from "@/features/keeper/components/keeper-home"
import { keeperOverview } from "@/features/keeper/server/service"
import { requirePage } from "@/lib/page-access"

export const metadata: Metadata = { title: "Secret Keeper" }

export default async function SecretKeeperPage() {
  const session = await requirePage("/secret-keeper")
  return <KeeperHome initial={await keeperOverview(session.user.id)} />
}
