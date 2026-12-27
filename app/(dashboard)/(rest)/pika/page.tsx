import type { Metadata } from "next"
import { PikaSetupPage } from "@/features/pika/components/setup/pika-setup"
import { isAdmin } from "@/lib/account-policy"
import { requirePage } from "@/lib/page-access"
import { HydrateClient, prefetch, trpc } from "@/trpc/server"

export const metadata: Metadata = { title: "Pika" }

export default async function PikaPage() {
  const session = await requirePage("/pika")
  prefetch(trpc.pika.setup.queryOptions())
  return (
    <HydrateClient>
      <PikaSetupPage isAdmin={await isAdmin(session.user.id)} />
    </HydrateClient>
  )
}
