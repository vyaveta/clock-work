"use client"

import { Suspense, useEffect } from "react"
import Link from "next/link"
import { ErrorBoundary } from "react-error-boundary"
import { AlertTriangleIcon, CompassIcon, Loader2Icon, SearchIcon, SearchXIcon, Share2Icon, StarIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"
import { useEntitySearch } from "@/hooks/use-entity-search"
import { EXPLORE_PAGE_SIZE, type ExploreFilter, type ExploreSort } from "../params"
import { useExploreParams, useExploreTags, useShownExploreParams, useSuspenseExplore } from "../hooks/use-explore"
import { ExploreCard } from "./explore-card"

const SORT_LABELS: Record<ExploreSort, string> = { popular: "Popular", stars: "Most starred", forks: "Most forked", newest: "Newest" }
const FILTER_LABELS: Record<ExploreFilter, string> = { all: "All", starred: "Starred", mine: "Yours" }

// Columns follow the space the page actually has (the sidebar may be open), not the window width.
export const EXPLORE_GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-4"

/* ---------- Page frame ---------- */

export const ExploreContainer = ({ children }: { children: React.ReactNode }) => (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
                <h1 className="text-2xl font-semibold tracking-tight">Explore</h1>
                <p className="mt-1 max-w-xl text-sm text-muted-foreground">
                    Workflows people have shared. Star the ones you like, or fork a copy and make it your own.
                </p>
            </div>
            <Button variant="outline" asChild>
                <Link href="/workflows" title="Open a workflow's menu, or the workflow itself, and choose Share">
                    <Share2Icon className="size-4" />Share yours
                </Link>
            </Button>
        </header>
        <ExploreToolbar />
        <ErrorBoundary fallback={null}>
            <ExploreTags />
        </ErrorBoundary>
        {children}
        <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
                <ExplorePagination />
            </Suspense>
        </ErrorBoundary>
    </div>
)

/* ---------- Search, filter and sort ---------- */

function ExploreToolbar() {
    const [params, setParams] = useExploreParams()
    const { searchValue, setSearchChange } = useEntitySearch({ params, setParams })
    const { updating } = useShownExploreParams()

    return (
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <div className="relative lg:max-w-80 lg:min-w-0 lg:flex-1">
                {updating
                    ? <Loader2Icon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
                    : <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />}
                <Input
                    value={searchValue}
                    onChange={(event) => setSearchChange(event.target.value)}
                    onKeyDown={(event) => { if (event.key === "Escape") { setSearchChange(""); event.currentTarget.blur() } }}
                    placeholder="Search by name, description or tag"
                    aria-label="Search public workflows"
                    className="h-9 bg-card pr-9 pl-9"
                />
                {searchValue && (
                    <button type="button" onClick={() => setSearchChange("")} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Clear search">
                        <XIcon className="size-3.5" />
                    </button>
                )}
            </div>
            <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
                <ToggleGroup
                    type="single"
                    variant="outline"
                    size="sm"
                    spacing={0}
                    value={params.filter}
                    onValueChange={(filter) => { if (filter) setParams({ filter: filter as ExploreFilter, page: 1 }) }}
                    aria-label="Show"
                    className="bg-card"
                >
                    {(Object.keys(FILTER_LABELS) as ExploreFilter[]).map((filter) => (
                        <ToggleGroupItem key={filter} value={filter} className="px-3">
                            {filter === "starred" && <StarIcon className="size-3.5" />}
                            {FILTER_LABELS[filter]}
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>
                <span className="ml-auto text-xs whitespace-nowrap text-muted-foreground lg:ml-2">Sort by</span>
                <Select value={params.sort} onValueChange={(sort) => setParams({ sort: sort as ExploreSort, page: 1 })}>
                    <SelectTrigger className="w-36 bg-card" aria-label="Sort public workflows">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent align="end">
                        {(Object.keys(SORT_LABELS) as ExploreSort[]).map((sort) => <SelectItem key={sort} value={sort}>{SORT_LABELS[sort]}</SelectItem>)}
                    </SelectContent>
                </Select>
            </div>
        </div>
    )
}

/** The most used tags, to filter by with one click. */
function ExploreTags() {
    const { data: tags } = useExploreTags()
    const [params, setParams] = useExploreParams()
    const shown = tags ?? []
    // A tag from a link may not be among the popular ones; it still shows, so it can be cleared.
    const all = params.tag && !shown.some((item) => item.tag === params.tag) ? [{ tag: params.tag, count: null }, ...shown] : shown
    if (!all.length) return null

    return (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by tag">
            <span className="mr-1 text-xs text-muted-foreground">Tags</span>
            {all.map(({ tag, count }) => {
                const active = params.tag === tag
                return (
                    <button
                        key={tag}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setParams({ tag: active ? "" : tag, page: 1 })}
                        className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                            active ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
                        )}
                    >
                        #{tag}
                        {count !== null && <span className={cn("tabular-nums", active ? "text-primary-foreground/80" : "text-muted-foreground/70")}>{count}</span>}
                        {active && <XIcon className="size-3" aria-hidden />}
                    </button>
                )
            })}
        </div>
    )
}

/* ---------- The grid ---------- */

export const ExploreList = () => {
    const { data } = useSuspenseExplore()
    const [, setParams] = useExploreParams()
    const { shown, updating } = useShownExploreParams()

    // A page past the end (after the last workflow on it went private, or from an old link)
    // moves back to the last page that has workflows.
    const pastTheEnd = !data.items.length && data.totalCount > 0 && data.page > data.totalPages
    useEffect(() => {
        if (pastTheEnd) setParams({ page: data.totalPages })
    }, [pastTheEnd, data.totalPages, setParams])

    if (pastTheEnd) return <ExploreLoading />
    if (!data.items.length) return <ExploreEmpty filter={shown.filter} search={shown.search} tag={shown.tag} updating={updating} />

    return (
        <div className={cn(EXPLORE_GRID, "transition-opacity", updating && "opacity-60")} aria-busy={updating}>
            {data.items.map((workflow) => <ExploreCard key={workflow.publicId} workflow={workflow} />)}
        </div>
    )
}

function ExploreEmpty({ filter, search, tag, updating }: { filter: ExploreFilter; search: string; tag: string; updating: boolean }) {
    const [, setParams] = useExploreParams()
    const frame = cn("flex flex-col items-center rounded-xl border border-dashed px-6 py-16 text-center transition-opacity", updating && "opacity-60")

    if (search || tag) {
        return (
            <div className={frame}>
                <SearchXIcon className="size-8 text-muted-foreground/60" />
                <p className="mt-3 font-medium">
                    {search ? <>No public workflow matches &ldquo;{search}&rdquo;{tag && <> with #{tag}</>}</> : <>No public workflows tagged #{tag}</>}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">Try fewer words, or another tag.</p>
                <Button variant="outline" size="sm" className="mt-4" onClick={() => setParams({ search: "", tag: "", page: 1 })}>Clear search and tag</Button>
            </div>
        )
    }

    const empty = {
        starred: {
            icon: StarIcon,
            title: "You haven't starred anything yet",
            text: "Star workflows you like, and they'll wait for you here.",
            action: <Button variant="outline" size="sm" onClick={() => setParams({ filter: "all", page: 1 })}>Browse all workflows</Button>,
        },
        mine: {
            icon: Share2Icon,
            title: "You haven't shared a workflow yet",
            text: "Open one of your workflows and choose Share to list it here.",
            action: <Button variant="outline" size="sm" asChild><Link href="/workflows">Go to your workflows</Link></Button>,
        },
        all: {
            icon: CompassIcon,
            title: "Nothing's been shared yet",
            text: "Be the first: open one of your workflows and choose Share.",
            action: <Button variant="outline" size="sm" asChild><Link href="/workflows">Go to your workflows</Link></Button>,
        },
    }[filter]

    return (
        <div className={frame}>
            <empty.icon className="size-8 text-muted-foreground/60" />
            <p className="mt-3 font-medium">{empty.title}</p>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">{empty.text}</p>
            <div className="mt-4">{empty.action}</div>
        </div>
    )
}

/* ---------- Paging ---------- */

function ExplorePagination() {
    const { data, isFetching } = useSuspenseExplore()
    const [, setParams] = useExploreParams()
    const { updating } = useShownExploreParams()
    if (data.totalPages <= 1) return null
    const from = (data.page - 1) * EXPLORE_PAGE_SIZE + 1
    const to = Math.min(data.totalCount, data.page * EXPLORE_PAGE_SIZE)
    const go = (page: number) => {
        setParams({ page })
        window.scrollTo({ top: 0, behavior: "smooth" })
    }
    return (
        <div className="flex items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground tabular-nums">{from === to ? from : `${from}–${to}`} of {data.totalCount}</p>
            <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={!data.hasPrevPage || isFetching || updating} onClick={() => go(data.page - 1)}>Previous</Button>
                <Button variant="outline" size="sm" disabled={!data.hasNextPage || isFetching || updating} onClick={() => go(data.page + 1)}>Next</Button>
            </div>
        </div>
    )
}

/* ---------- Loading and errors ---------- */

export const ExploreLoading = () => (
    <div className={EXPLORE_GRID} aria-busy="true" aria-label="Loading public workflows">
        {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="rounded-xl border bg-card p-4">
                <div className="flex items-center gap-2.5">
                    {Array.from({ length: 3 }, (_, tile) => <Skeleton key={tile} className="size-8 rounded-lg" />)}
                </div>
                <Skeleton className="mt-5 h-4 w-2/3" />
                <Skeleton className="mt-2 h-3 w-full" />
                <Skeleton className="mt-1.5 h-3 w-1/2" />
                <div className="mt-4 flex justify-between border-t pt-3"><Skeleton className="h-4 w-24" /><Skeleton className="h-3 w-16" /></div>
            </div>
        ))}
    </div>
)

export const ExploreError = () => (
    <div className="flex flex-col items-center rounded-xl border border-destructive/25 bg-destructive/5 px-6 py-14 text-center">
        <AlertTriangleIcon className="size-7 text-destructive" />
        <p className="mt-3 font-medium">Public workflows could not be loaded</p>
        <p className="mt-1 text-sm text-muted-foreground">Check your connection, then try again.</p>
        <Button variant="outline" size="sm" className="mt-4" onClick={() => window.location.reload()}>Try again</Button>
    </div>
)
