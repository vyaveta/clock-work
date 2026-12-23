"use client"

import { useState } from "react"
import Link from "next/link"
import { Loader2Icon, UserCheckIcon, UserPlusIcon, UserRoundIcon } from "lucide-react"
import { ErrorState } from "@/components/error/error-state"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { UserAvatar } from "@/components/user-avatar"
import { useFollows, useSetFollow } from "../hooks/use-follow"

type Direction = "followers" | "following"

const PAGE = 20

/** Follow or unfollow, for someone else's profile. Shows the state it is heading for while the change is saved. */
export function FollowButton({ userId, following }: { userId: string; following: boolean }) {
    const follow = useSetFollow()
    const pending = follow.isPending && follow.variables?.userId === userId
    const shown = pending ? follow.variables.following : following
    return (
        <Button
            type="button"
            variant={shown ? "outline" : "default"}
            aria-pressed={shown}
            disabled={pending}
            onClick={() => follow.mutate({ userId, following: !shown })}
            className="disabled:opacity-100"
        >
            {pending ? <Loader2Icon className="animate-spin" /> : shown ? <UserCheckIcon /> : <UserPlusIcon />}
            {shown ? "Following" : "Follow"}
        </Button>
    )
}

/** "12 followers · 3 following", each opening the list of people. */
export function FollowCounts({ userId, followers, following }: { userId: string; followers: number; following: number }) {
    const [open, setOpen] = useState<Direction | null>(null)
    // The list keeps its last direction while the dialog fades out.
    const [last, setLast] = useState<Direction>("followers")
    const show = (direction: Direction) => {
        setLast(direction)
        setOpen(direction)
    }
    const link = "rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
    return (
        <>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <button type="button" aria-haspopup="dialog" onClick={() => show("followers")} className={link}>
                    <span className="font-semibold text-foreground tabular-nums">{followers.toLocaleString("en")}</span> {followers === 1 ? "follower" : "followers"}
                </button>
                <button type="button" aria-haspopup="dialog" onClick={() => show("following")} className={link}>
                    <span className="font-semibold text-foreground tabular-nums">{following.toLocaleString("en")}</span> following
                </button>
            </p>
            <FollowsDialog userId={userId} direction={last} open={open !== null} onClose={() => setOpen(null)} />
        </>
    )
}

function FollowsDialog({ userId, direction, open, onClose }: { userId: string; direction: Direction; open: boolean; onClose: () => void }) {
    const [limit, setLimit] = useState(PAGE)
    const { data, error, isPending, isError, isFetching, refetch } = useFollows({ userId, direction, limit }, open)

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) { onClose(); setLimit(PAGE) } }}>
            <DialogContent className="max-h-[85vh] gap-3 overflow-hidden sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{direction === "followers" ? "Followers" : "Following"}</DialogTitle>
                    <DialogDescription>
                        {direction === "followers" ? "People who follow this profile." : "People this profile follows."}
                    </DialogDescription>
                </DialogHeader>
                <div className="-mx-1 min-h-24 overflow-y-auto px-1">
                    {isPending ? (
                        <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
                    ) : isError ? (
                        <ErrorState compact error={error} title="This list couldn't load" onRetry={() => void refetch()} />
                    ) : !data.people.length ? (
                        <p className="py-6 text-center text-sm text-muted-foreground">
                            {direction === "followers" ? "No one follows this profile yet." : "Not following anyone yet."}
                        </p>
                    ) : (
                        <ul data-pika="private" className="divide-y">
                            {data.people.map(({ person, since }, index) => (
                                <li key={`${index}-${since.getTime()}`} className="flex items-center gap-3 py-2.5">
                                    {person ? (
                                        <>
                                            <Link href={`/people/${encodeURIComponent(person.id)}`} onClick={onClose} className="flex min-w-0 flex-1 items-center gap-3 rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                                                <UserAvatar name={person.name} image={person.image} className="size-9" />
                                                <span className="truncate text-sm font-medium">{person.name}</span>
                                            </Link>
                                            {person.isSelf && <Badge variant="secondary">You</Badge>}
                                        </>
                                    ) : (
                                        <>
                                            <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full border border-dashed text-muted-foreground">
                                                <UserRoundIcon className="size-4" />
                                            </span>
                                            <span className="text-sm text-muted-foreground">Private user</span>
                                        </>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                {data?.hasMore && (
                    <Button variant="outline" size="sm" disabled={isFetching} onClick={() => setLimit((current) => current + PAGE)}>
                        Show more
                    </Button>
                )}
            </DialogContent>
        </Dialog>
    )
}
