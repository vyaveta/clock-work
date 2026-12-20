import { InviteForm } from "@/features/auth/components/invite-form"
import { findInvite } from "@/features/admin/server/accounts"
import { getSession } from "@/lib/auth-utils"
import type { Metadata } from "next"

export const metadata: Metadata = { title: "You're invited" }

type Props = {
  searchParams: Promise<{ token?: string | string[] }>
}

/** Opened from the link an admin sends after creating an account: the person sets their password here. */
const Invite = async ({ searchParams }: Props) => {
  const { token } = await searchParams
  const value = typeof token === "string" ? token : ""
  const [invite, session] = await Promise.all([findInvite(value), getSession()])

  return <InviteForm token={value} invite={invite} signedInAs={session?.user.email ?? null} />
}

export default Invite
