import type { Metadata } from "next"
import { ProfileView } from "@/features/profile/components/profile-view"
import { requireAuth } from "@/lib/auth-utils"
import { HydrateClient, prefetch, trpc } from "@/trpc/server"

export const metadata: Metadata = { title: "Profile" }

const Profile = async () => {
    await requireAuth()
    prefetch(trpc.profile.get.queryOptions())

    return (
        <HydrateClient>
            <ProfileView />
        </HydrateClient>
    )
}

export default Profile
