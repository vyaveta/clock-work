"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { UserRoundIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { UserAvatar } from "@/components/user-avatar"
import { useTRPC } from "@/trpc/client"
import type { inferRouterOutputs } from "@trpc/server"
import type { AppRouter } from "@/trpc/routers/_app"
import { SocialLinks } from "./social-links"

type Author = { id: string; name: string; image: string | null; isSelf: boolean } | null
type PersonResult = inferRouterOutputs<AppRouter>["people"]["get"]
type VisiblePerson = Extract<PersonResult, { visible: true }>

const isVisible = (person: PersonResult | undefined): person is VisiblePerson => person?.visible === true

/** Who made a public workflow, with their bio and links, or a note that their profile is private. */
export function AuthorCard({ author }: { author: Author }) {
    if (!author) {
        return (
            <section className="rounded-xl border bg-card p-4">
                <p className="text-xs font-medium text-muted-foreground">Made by</p>
                <div className="mt-2 flex items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-dashed text-muted-foreground">
                        <UserRoundIcon className="size-4" />
                    </span>
                    <div className="min-w-0">
                        <p className="font-medium">Private user</p>
                        <p className="text-xs text-muted-foreground">This person keeps their profile private.</p>
                    </div>
                </div>
            </section>
        )
    }
    return <AuthorDetails author={author} />
}

function AuthorDetails({ author }: { author: NonNullable<Author> }) {
    const trpc = useTRPC()
    const { data } = useQuery(trpc.people.get.queryOptions({ userId: author.id }))
    const profile = isVisible(data) ? data : null
    const href = `/people/${encodeURIComponent(author.id)}`

    return (
        <section className="rounded-xl border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Made by</p>
            <Link href={href} data-pika="private" className="group mt-2 flex items-center gap-3 rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <UserAvatar name={author.name} image={author.image} className="size-10" />
                <div className="min-w-0">
                    <p className="truncate font-medium group-hover:underline">{author.name}{author.isSelf && <span className="font-normal text-muted-foreground"> (you)</span>}</p>
                    {profile && (
                        <p className="text-xs text-muted-foreground tabular-nums">
                            {profile.stats.workflows} public workflow{profile.stats.workflows === 1 ? "" : "s"} · {profile.stats.stars} star{profile.stats.stars === 1 ? "" : "s"}
                        </p>
                    )}
                </div>
            </Link>
            {profile?.person.bio && <p className="mt-3 line-clamp-4 text-sm whitespace-pre-line text-muted-foreground">{profile.person.bio}</p>}
            {profile && <SocialLinks links={profile.person.links} short className="mt-3" />}
            <Button variant="outline" size="sm" className="mt-4 w-full" asChild>
                <Link href={href}>View profile</Link>
            </Button>
        </section>
    )
}
