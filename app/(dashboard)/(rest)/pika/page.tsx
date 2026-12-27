import type { Metadata } from "next"
import { PikaSetupPage } from "@/features/pika/components/setup/pika-setup"
import { isAdmin } from "@/lib/account-policy"
import { requireAuth } from "@/lib/auth-utils"
import { HydrateClient, prefetch, trpc } from "@/trpc/server"

export const metadata: Metadata = { title: "Pika" }

export default async function PikaPage() {
  const session = await requireAuth()
  prefetch(trpc.pika.setup.queryOptions())
  return (
    <HydrateClient>
      <PikaSetupPage isAdmin={await isAdmin(session.user.id)} />
    </HydrateClient>
  )
}
