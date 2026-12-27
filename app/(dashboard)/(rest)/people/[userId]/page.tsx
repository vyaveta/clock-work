import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { TRPCError } from "@trpc/server"
import { PersonView } from "@/features/people/components/person-view"
import { requirePage } from "@/lib/page-access"
import { getQueryClient, HydrateClient, prefetch, trpc } from "@/trpc/server"

type Props = { params: Promise<{ userId: string }> }

/** The profile, loaded once per request for both the title and the page. Null when there's no such user. */
async function loadPerson(userId: string) {
    try {
        return await getQueryClient().fetchQuery(trpc.people.get.queryOptions({ userId }))
    } catch (error) {
        if (error instanceof TRPCError && (error.code === "NOT_FOUND" || error.code === "BAD_REQUEST")) return null
        throw error
    }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    await requirePage("/people")
    const person = await loadPerson((await params).userId)
    return { title: person?.visible ? person.person.name : "Profile" }
}

export default async function PersonPage({ params }: Props) {
    await requirePage("/people")
    const { userId } = await params
    const person = await loadPerson(userId)
    if (!person) notFound()
    if (person.visible) prefetch(trpc.explore.list.queryOptions({ authorId: userId, page: 1, sort: "popular" }))

    return (
        <HydrateClient>
            <PersonView userId={userId} />
        </HydrateClient>
    )
}
