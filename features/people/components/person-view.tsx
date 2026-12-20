"use client"

import { Suspense, useState } from "react"
import Link from "next/link"
import { ErrorBoundary, type FallbackProps } from "react-error-boundary"
import { keepPreviousData, useQuery, useSuspenseQuery } from "@tanstack/react-query"
import type { inferRouterOutputs } from "@trpc/server"
import {
    ArrowLeftIcon, EyeIcon, GitForkIcon, LockIcon, Share2Icon, StarIcon, WorkflowIcon, type LucideIcon,
} from "lucide-react"
import { ErrorState } from "@/components/error/error-state"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { UserAvatar } from "@/components/user-avatar"
import { describeError } from "@/lib/error-info"
import { cn } from "@/lib/utils"
import { useTRPC } from "@/trpc/client"
import type { AppRouter } from "@/trpc/routers/_app"
import { EXPLORE_GRID, ExploreLoading } from "@/features/explore/components/explore"
import { ExploreCard } from "@/features/explore/components/explore-card"
import { EXPLORE_PAGE_SIZE } from "@/features/explore/params"
import { FollowButton, FollowCounts } from "./follow-controls"
import { KeySkills } from "./key-skills"
import { SocialLinks } from "./social-links"

type VisiblePerson = Extract<inferRouterOutputs<AppRouter>["people"]["get"], { visible: true }>

// A fixed locale and time zone, so the server and the browser write the same date.
const monthYear = (date: Date) => date.toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" })

/* ---------- Page frame ---------- */

export function PersonView({ userId }: { userId: string }) {
    return (
        <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <Link href="/explore" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
                <ArrowLeftIcon className="size-4" />Explore
            </Link>
            <ErrorBoundary FallbackComponent={PersonError}>
                <Suspense fallback={<PersonLoading />}>
                    <Person userId={userId} />
                </Suspense>
            </ErrorBoundary>
        </div>
    )
}

function Person({ userId }: { userId: string }) {
    const trpc = useTRPC()
    const { data } = useSuspenseQuery(trpc.people.get.queryOptions({ userId }))
    if (!data.visible) return <PrivateProfile />
    return (
        <>
            {data.isSelf && <SelfNotice isPublic={data.isPublic} />}
            <PersonHeader profile={data} />
            <PersonWorkflows userId={userId} isSelf={data.isSelf} />
        </>
    )
}

function SelfNotice({ isPublic }: { isPublic: boolean }) {
    return (
        <div className={cn(
            "flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm",
            isPublic ? "bg-muted/30" : "border-amber-500/30 bg-amber-500/5",
        )}>
            {isPublic
                ? <EyeIcon className="size-4 shrink-0 text-muted-foreground" />
                : <LockIcon className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />}
            <p className="min-w-0 flex-1">
                {isPublic
                    ? "This is your profile as other people see it."
                    : <>Your profile is private, so only you see this page. Others see &ldquo;This profile is private&rdquo;, and your shared workflows show &ldquo;Private user&rdquo;.</>}
            </p>
            <Button size="sm" variant="outline" asChild>
                <Link href="/profile#public-profile">Edit profile</Link>
            </Button>
        </div>
    )
}

function PersonHeader({ profile }: { profile: VisiblePerson }) {
    const { person, stats, follows, isSelf } = profile
    return (
        <section className="overflow-hidden rounded-xl border bg-card">
            <div aria-hidden className="h-20 bg-linear-to-r from-primary/30 via-primary/10 to-transparent sm:h-24" />
            <div className="flex flex-wrap items-end gap-x-4 gap-y-3 px-5 pb-5">
                <UserAvatar
                    name={person.name}
                    image={person.image}
                    className="-mt-10 size-20 shrink-0 ring-4 ring-card sm:size-24"
                    fallbackClassName="text-2xl sm:text-3xl"
                />
                <div className="min-w-0 flex-1 basis-56">
                    <h1 className="truncate text-2xl font-semibold tracking-tight">{person.name}</h1>
                    <p className="text-sm text-muted-foreground">Member since {monthYear(person.memberSince)}</p>
                </div>
                {!isSelf && <FollowButton userId={person.id} following={follows.viewerFollows} />}
            </div>
            <div className="px-5 pb-5">
                <FollowCounts userId={person.id} followers={follows.followers} following={follows.following} />
            </div>
            {(person.bio || person.links.length > 0 || person.skills.length > 0) && (
                <div className="space-y-3 px-5 pb-5">
                    {person.bio && <p className="max-w-2xl text-sm whitespace-pre-line">{person.bio}</p>}
                    <KeySkills skills={person.skills} />
                    <SocialLinks links={person.links} />
                </div>
            )}
            <div className="grid grid-cols-3 divide-x border-t">
                <Count icon={WorkflowIcon} label="Public workflows" value={stats.workflows} />
                <Count icon={StarIcon} label="Stars" value={stats.stars} />
                <Count icon={GitForkIcon} label="Forks" value={stats.forks} />
            </div>
        </section>
    )
}

function Count({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: number }) {
    return (
        <div className="px-4 py-3 sm:px-5">
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Icon className="size-3.5" />{label}</p>
            <p className="mt-1 text-xl font-semibold tracking-tight tabular-nums">{value.toLocaleString("en")}</p>
        </div>
    )
}

/** Their public workflows, most popular first. */
function PersonWorkflows({ userId, isSelf }: { userId: string; isSelf: boolean }) {
    const trpc = useTRPC()
    const [page, setPage] = useState(1)
    const { data, error, isPending, isError, isPlaceholderData, refetch } = useQuery({
        ...trpc.explore.list.queryOptions({ authorId: userId, page, sort: "popular" }),
        placeholderData: keepPreviousData,
    })

    const go = (next: number) => {
        setPage(next)
        document.getElementById("person-workflows")?.scrollIntoView({ behavior: "smooth", block: "start" })
    }

    return (
        <section id="person-workflows" className="scroll-mt-6 space-y-4">
            <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                {isSelf ? "Your public workflows" : "Public workflows"}
                {data && data.totalCount > 0 && <span className="rounded-full bg-muted px-2 text-xs font-medium text-muted-foreground">{data.totalCount}</span>}
            </h2>
            {isPending ? (
                <ExploreLoading />
            ) : isError ? (
                <ErrorState compact error={error} title="Their workflows could not be loaded" onRetry={() => void refetch()} />
            ) : !data.items.length ? (
                <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-12 text-center">
                    <Share2Icon className="size-7 text-muted-foreground/60" />
                    <p className="mt-3 font-medium">{isSelf ? "You haven't shared a workflow yet" : "Nothing shared yet"}</p>
                    {isSelf && <p className="mt-1 text-sm text-muted-foreground">Open one of your workflows and choose Share to list it here.</p>}
                    {isSelf && <Button variant="outline" size="sm" className="mt-4" asChild><Link href="/workflows">Go to your workflows</Link></Button>}
                </div>
            ) : (
                <>
                    <div className={cn(EXPLORE_GRID, "transition-opacity", isPlaceholderData && "opacity-60")} aria-busy={isPlaceholderData}>
                        {data.items.map((workflow) => <ExploreCard key={workflow.publicId} workflow={workflow} />)}
                    </div>
                    {data.totalPages > 1 && (
                        <div className="flex items-center justify-between gap-4">
                            <p className="text-sm text-muted-foreground tabular-nums">
                                {(data.page - 1) * EXPLORE_PAGE_SIZE + 1}–{Math.min(data.totalCount, data.page * EXPLORE_PAGE_SIZE)} of {data.totalCount}
                            </p>
                            <div className="flex gap-2">
                                <Button variant="outline" size="sm" disabled={!data.hasPrevPage || isPlaceholderData} onClick={() => go(page - 1)}>Previous</Button>
                                <Button variant="outline" size="sm" disabled={!data.hasNextPage || isPlaceholderData} onClick={() => go(page + 1)}>Next</Button>
                            </div>
                        </div>
                    )}
                </>
            )}
        </section>
    )
}

function PrivateProfile() {
    return (
        <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-16 text-center">
            <span className="flex size-12 items-center justify-center rounded-full border border-dashed text-muted-foreground">
                <LockIcon className="size-5" />
            </span>
            <h1 className="mt-3 text-lg font-semibold">This profile is private</h1>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">Its owner keeps their name, photo and links to themselves.</p>
            <Button variant="outline" size="sm" className="mt-4" asChild><Link href="/explore">Browse Explore</Link></Button>
        </div>
    )
}

/* ---------- Loading and errors ---------- */

function PersonLoading() {
    return (
        <div className="space-y-6" aria-busy="true" aria-label="Loading the profile">
            <div className="overflow-hidden rounded-xl border bg-card">
                <Skeleton className="h-20 rounded-none sm:h-24" />
                <div className="flex items-end gap-4 px-5 pb-5">
                    <Skeleton className="-mt-10 size-20 rounded-full sm:size-24" />
                    <div className="space-y-2"><Skeleton className="h-6 w-48" /><Skeleton className="h-4 w-32" /></div>
                </div>
            </div>
            <ExploreLoading />
        </div>
    )
}

function PersonError({ error }: FallbackProps) {
    const missing = describeError(error).kind === "missing"
    return (
        <ErrorState
            error={error}
            title={missing ? "This profile isn't available" : "This profile could not be loaded"}
            actions={<Button variant="outline" size="sm" asChild><Link href="/explore">Back to Explore</Link></Button>}
        />
    )
}
