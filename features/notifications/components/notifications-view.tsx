"use client"

import { useState } from "react"
import Link from "next/link"
import { BellIcon, CheckCheckIcon, Settings2Icon } from "lucide-react"
import { ErrorState } from "@/components/error/error-state"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { NOTIFICATIONS_PAGE } from "../lib/constants"
import { useDismissNotification, useMarkAllRead, useMarkRead, useNotifications } from "../hooks/use-notifications"
import { NotificationItem } from "./notification-item"

type Filter = "all" | "unread"

/**
 * Everything the person was told, newest first. This is the only place notifications appear: nothing
 * pops up over the app, whatever the type. Admin messages ("What's new") are listed here like the rest.
 */
export function NotificationsView() {
    const [filter, setFilter] = useState<Filter>("all")
    const [limit, setLimit] = useState(NOTIFICATIONS_PAGE)
    const { data, error, isPending, isError, isFetching, refetch } = useNotifications({ filter, limit })
    const markRead = useMarkRead()
    const markAll = useMarkAllRead()
    const dismiss = useDismissNotification()

    const unread = data?.unread ?? 0
    const changeFilter = (next: Filter) => {
        setFilter(next)
        setLimit(NOTIFICATIONS_PAGE)
    }

    return (
        <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Notifications</h1>
                    <p className="mt-1 max-w-xl text-sm text-muted-foreground">
                        New followers and stars, how your workflows are doing, answers to your job emails, your quests for the day, and news from the Clock Work team.
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => markAll.mutate()} disabled={!unread || markAll.isPending}>
                        <CheckCheckIcon />Mark all as read
                    </Button>
                    <Button variant="outline" asChild>
                        <Link href="/settings#notifications"><Settings2Icon />Choose what you get</Link>
                    </Button>
                </div>
            </header>

            <ToggleGroup
                type="single"
                variant="outline"
                spacing={0}
                value={filter}
                onValueChange={(next) => { if (next) changeFilter(next as Filter) }}
                aria-label="Which notifications to show"
                data-pika="free"
            >
                <ToggleGroupItem value="all" className="px-3">All</ToggleGroupItem>
                <ToggleGroupItem value="unread" className="gap-1.5 px-3">
                    Unread
                    {unread > 0 && <span className="rounded-full bg-primary/12 px-1.5 text-xs font-medium text-primary tabular-nums">{unread > 99 ? "99+" : unread}</span>}
                </ToggleGroupItem>
            </ToggleGroup>

            {isPending ? (
                <Loading />
            ) : isError ? (
                <ErrorState error={error} title="Your notifications couldn't load" onRetry={() => void refetch()} />
            ) : !data.items.length ? (
                <Empty filter={filter} />
            ) : (
                <>
                    <ul className="divide-y overflow-hidden rounded-xl border bg-card" aria-busy={isFetching}>
                        {data.items.map((item) => (
                            <NotificationItem
                                key={item.id}
                                item={item}
                                onRead={(id) => markRead.mutate({ ids: [id] })}
                                onDismiss={(id) => dismiss.mutate({ id })}
                            />
                        ))}
                    </ul>
                    {data.hasMore && (
                        <div className="flex justify-center">
                            <Button variant="outline" onClick={() => setLimit((current) => current + NOTIFICATIONS_PAGE)} disabled={isFetching}>
                                Show more
                            </Button>
                        </div>
                    )}
                </>
            )}
        </div>
    )
}

function Loading() {
    return (
        <div className="divide-y overflow-hidden rounded-xl border bg-card" aria-busy="true" aria-label="Loading your notifications">
            {[0, 1, 2, 3].map((row) => (
                <div key={row} className="flex gap-3 px-5 py-4">
                    <Skeleton className="size-9 shrink-0 rounded-full" />
                    <div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-1/3" /></div>
                </div>
            ))}
        </div>
    )
}

function Empty({ filter }: { filter: Filter }) {
    return (
        <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-14 text-center">
            <span className="flex size-12 items-center justify-center rounded-full border border-dashed text-muted-foreground">
                <BellIcon className="size-5" />
            </span>
            <p className="mt-3 font-medium">{filter === "unread" ? "You're all caught up" : "Nothing here yet"}</p>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                {filter === "unread"
                    ? "Everything has been read."
                    : "When someone follows you or stars one of your workflows, when a run fails, when a quest is due, or when there's news from the team, it shows up here."}
            </p>
        </div>
    )
}
