"use client"

import { Suspense, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ErrorBoundary } from "react-error-boundary"
import {
    AlertTriangleIcon, ChevronRightIcon, KeyRoundIcon, Loader2Icon, MoreHorizontalIcon, PencilIcon, PlusIcon, SearchIcon, SearchXIcon,
    ShieldCheckIcon, Trash2Icon, XIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Kbd } from "@/components/ui/kbd"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { useEntitySearch } from "@/hooks/use-entity-search"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { CREDENTIAL_TYPES, CREDENTIAL_TYPE_ORDER, isAppCredential, isWebhookCredential, nounOf, secretWord } from "../credential-types"
import { useSuspenseCredentials } from "../hooks/use-credentials"
import { useCredentialsParams, useShownCredentialsParams } from "../hooks/use-credentials-params"
import { CredentialLogo, CredentialTile } from "./credential-logo"
import { DeleteCredentialDialog } from "./delete-credential-dialog"

type CredentialSummary = ReturnType<typeof useSuspenseCredentials>["data"]["items"][number]

// Columns follow the space the page actually has (the sidebar may be open), not the window width.
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-4"

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`

/* ---------- Page frame ---------- */

export const CredentialsContainer = ({ children }: { children: React.ReactNode }) => (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
                <h1 className="text-2xl font-semibold tracking-tight">Credentials</h1>
                <p className="mt-1 max-w-xl text-sm text-muted-foreground">
                    The API keys, apps and webhooks your steps use. Add one once, then choose it in any step.
                </p>
            </div>
            <Button asChild>
                <Link href="/credentials/new"><PlusIcon className="size-4" />New credential</Link>
            </Button>
        </header>
        <CredentialsToolbar />
        {children}
        <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
                <CredentialsPagination />
            </Suspense>
        </ErrorBoundary>
    </div>
)

/* ---------- Search ---------- */

const isTyping = (target: EventTarget | null) =>
    target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))

function CredentialsToolbar() {
    const [params, setParams] = useCredentialsParams()
    const { searchValue, setSearchChange } = useEntitySearch({ params, setParams })
    const { updating } = useShownCredentialsParams()
    const input = useRef<HTMLInputElement>(null)

    // "/" jumps to the search box, as on the workflows page.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target) || document.querySelector("[role=dialog],[role=alertdialog]")) return
            event.preventDefault()
            input.current?.focus()
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    }, [])

    return (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative sm:max-w-80 sm:min-w-0 sm:flex-1">
                {updating
                    ? <Loader2Icon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
                    : <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />}
                <Input
                    ref={input}
                    value={searchValue}
                    onChange={(event) => setSearchChange(event.target.value)}
                    onKeyDown={(event) => { if (event.key === "Escape") { setSearchChange(""); event.currentTarget.blur() } }}
                    placeholder="Search credentials"
                    aria-label="Search credentials"
                    className="h-9 bg-card pr-9 pl-9"
                />
                {searchValue ? (
                    <button type="button" onClick={() => setSearchChange("")} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Clear search">
                        <XIcon className="size-3.5" />
                    </button>
                ) : (
                    <Kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 sm:inline-flex">/</Kbd>
                )}
            </div>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground sm:ml-auto">
                <ShieldCheckIcon className="size-3.5 shrink-0" />Secrets are encrypted when saved and never shown again.
            </p>
        </div>
    )
}

/* ---------- The grid ---------- */

export const CredentialsList = () => {
    const { data } = useSuspenseCredentials()
    const [, setParams] = useCredentialsParams()
    const { shown, updating } = useShownCredentialsParams()

    // A page past the end (after deleting the last credential on it, or from an old link)
    // moves back to the last page that has credentials.
    const pastTheEnd = !data.items.length && data.totalCount > 0 && data.page > data.totalPages
    useEffect(() => {
        if (pastTheEnd) setParams({ page: data.totalPages })
    }, [pastTheEnd, data.totalPages, setParams])

    if (data.allCount === 0) return <FirstCredential />
    if (pastTheEnd) return <CredentialsLoading />

    if (!data.items.length) {
        return (
            <div className={cn("flex flex-col items-center rounded-xl border border-dashed px-6 py-16 text-center transition-opacity", updating && "opacity-60")}>
                <SearchXIcon className="size-8 text-muted-foreground/60" />
                <p className="mt-3 font-medium">{shown.search ? <>No credential matches &ldquo;{shown.search}&rdquo;</> : "Nothing on this page"}</p>
                {shown.search && <p className="mt-1 text-sm text-muted-foreground">Search looks at names. Check the spelling, or search for part of the name.</p>}
                <Button variant="outline" size="sm" className="mt-4" onClick={() => setParams({ search: "", page: 1 })}>Show all credentials</Button>
            </div>
        )
    }

    return (
        <div className="space-y-6">
            <div className={cn(GRID, "transition-opacity", updating && "opacity-60")} aria-busy={updating}>
                {data.items.map((credential) => <CredentialCard key={credential.id} credential={credential} />)}
            </div>
            {!shown.search && (
                <div className="flex flex-wrap items-center gap-2 border-t pt-5">
                    <span className="mr-1 text-xs font-medium text-muted-foreground">Add a credential</span>
                    {CREDENTIAL_TYPE_ORDER.map((type) => (
                        <Button key={type} variant="outline" size="sm" className="bg-card" asChild>
                            <Link href={`/credentials/new?type=${type}`}><CredentialLogo type={type} className="size-3.5" />{CREDENTIAL_TYPES[type].label}</Link>
                        </Button>
                    ))}
                </div>
            )}
        </div>
    )
}

function UsageLine({ credential }: { credential: CredentialSummary }) {
    const { steps, workflows } = credential.usage
    const { pages, instagram, profiles } = credential.connected
    const used = steps ? ` · used by ${plural(steps, "step")}` : ""
    const [active, text] = credential.type === "META_APP"
        ? [pages > 0, `${pages ? `${plural(pages, "Page")}${instagram ? ` · ${instagram} Instagram` : ""} connected` : "No Pages connected yet"}${used}`]
        : credential.type === "LINKEDIN_APP"
        ? [profiles > 0, `${profiles ? `${plural(profiles, "profile")} connected` : "No profile connected yet"}${used}`]
        : [steps > 0, steps ? `Used by ${plural(steps, "step")}${workflows > 1 ? ` in ${workflows} workflows` : ""}` : "Not used by any step"]
    return (
        <span className={cn("inline-flex min-w-0 items-center gap-1.5", active ? "text-foreground" : "text-muted-foreground")}>
            <span className={cn("size-1.5 shrink-0 rounded-full", active ? "bg-primary" : "bg-muted-foreground/40")} />
            <span className="truncate">{text}</span>
        </span>
    )
}

function CredentialCard({ credential }: { credential: CredentialSummary }) {
    const [deleting, setDeleting] = useState(false)
    const info = CREDENTIAL_TYPES[credential.type]
    const href = `/credentials/${credential.id}`
    const { hint, appId, appName } = credential.details
    // A dialog opens only once the menu has fully closed, or the closing menu takes focus back.
    const dialogAfterMenu = useRef(false)

    return (
        <article className={cn(
            "group relative flex flex-col rounded-xl border bg-card p-4 transition-all duration-200",
            "hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-md focus-within:border-primary/35",
        )}>
            {/* The whole card opens the credential; the menu sits above this. */}
            <Link href={href} prefetch className="absolute inset-0 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-label={`Open ${credential.name}`} />

            <div className="flex items-start gap-3">
                <CredentialTile type={credential.type} />
                <div className="min-w-0 flex-1">
                    <h3 className="flex items-center gap-1 font-semibold tracking-tight transition-colors group-hover:text-primary">
                        <span className="truncate">{credential.name}</span>
                        <ChevronRightIcon className="size-4 shrink-0 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" />
                    </h3>
                    <p className="truncate text-xs text-muted-foreground">{info.label} {/key|token/i.test(info.kind) ? nounOf(info.kind) : isWebhookCredential(credential.type) ? "webhook" : appName ? `· ${appName}` : ""}</p>
                </div>
                {/* Not modal: a modal menu that opens a dialog can leave the page unclickable. */}
                <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="relative z-10 -mt-1 -mr-1 size-8 text-muted-foreground opacity-70 group-hover:opacity-100" aria-label={`Actions for ${credential.name}`}>
                            <MoreHorizontalIcon className="size-4" />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        align="end"
                        className="w-40"
                        onCloseAutoFocus={() => {
                            if (dialogAfterMenu.current) setDeleting(true)
                            dialogAfterMenu.current = false
                        }}
                    >
                        <DropdownMenuItem asChild><Link href={href}><PencilIcon />Edit</Link></DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => { dialogAfterMenu.current = true }}><Trash2Icon />Delete</DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>

            <p className="mt-3 truncate font-mono text-xs text-muted-foreground" title={isAppCredential(credential.type) ? "The app's ID. It is public, unlike its secret." : isWebhookCredential(credential.type) ? "The webhook's host and the end of its address" : "The start and end of the key"}>
                {credential.type === "META_APP" ? (appId ? `App ID ${appId}` : "App ID missing")
                    : credential.type === "LINKEDIN_APP" ? (appId ? `Client ID ${appId}` : "Client ID missing")
                        : hint ?? `Saved ${secretWord(credential.type)}`}
            </p>

            <div className="mt-3 flex items-center justify-between gap-3 border-t pt-3 text-xs">
                <UsageLine credential={credential} />
                <span className="shrink-0 text-muted-foreground">Updated <RelativeTime date={credential.updatedAt} /></span>
            </div>

            <DeleteCredentialDialog
                credential={credential}
                steps={credential.usage.steps}
                workflows={credential.usage.workflows}
                pages={credential.connected.pages}
                profiles={credential.connected.profiles}
                open={deleting}
                onOpenChange={setDeleting}
            />
        </article>
    )
}

/** Shown before the first credential exists. */
function FirstCredential() {
    return (
        <div className="rounded-2xl border border-dashed bg-card/50 px-6 py-12 text-center">
            <span className="mx-auto flex size-12 items-center justify-center rounded-2xl border bg-background shadow-sm">
                <KeyRoundIcon className="size-5 text-muted-foreground" />
            </span>
            <h2 className="mt-5 text-lg font-semibold tracking-tight">Add your first credential</h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">
                AI steps need an API key, social steps need your own app, and Discord and Slack steps need a webhook. Save it here once, then choose it in any step.
            </p>
            <div className="mx-auto mt-6 grid max-w-3xl gap-2 text-left sm:grid-cols-2 lg:grid-cols-3">
                {CREDENTIAL_TYPE_ORDER.map((type) => {
                    const info = CREDENTIAL_TYPES[type]
                    return (
                        <Link key={type} href={`/credentials/new?type=${type}`} className="group flex items-center gap-3 rounded-xl border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-primary/5">
                            <CredentialTile type={type} className="size-9" />
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-medium group-hover:text-primary">{info.label}</span>
                                <span className="block truncate text-xs text-muted-foreground">{info.blurb}</span>
                            </span>
                            <PlusIcon className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
                        </Link>
                    )
                })}
            </div>
        </div>
    )
}

/* ---------- Paging ---------- */

function CredentialsPagination() {
    const { data, isFetching } = useSuspenseCredentials()
    const [, setParams] = useCredentialsParams()
    const { shown, updating } = useShownCredentialsParams()
    if (data.totalPages <= 1) return null
    const from = (data.page - 1) * shown.pageSize + 1
    const to = Math.min(data.totalCount, data.page * shown.pageSize)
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

export const CredentialsLoading = () => (
    <div className={GRID} aria-busy="true" aria-label="Loading credentials">
        {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="rounded-xl border bg-card p-4">
                <div className="flex items-center gap-3">
                    <Skeleton className="size-10 rounded-xl" />
                    <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-2/3" />
                        <Skeleton className="h-3 w-1/3" />
                    </div>
                </div>
                <Skeleton className="mt-4 h-3 w-1/2" />
                <div className="mt-3 border-t pt-3"><Skeleton className="h-3 w-2/5" /></div>
            </div>
        ))}
    </div>
)

export const CredentialsError = () => (
    <div className="flex flex-col items-center rounded-xl border border-destructive/25 bg-destructive/5 px-6 py-14 text-center">
        <AlertTriangleIcon className="size-7 text-destructive" />
        <p className="mt-3 font-medium">This could not be loaded</p>
        <p className="mt-1 text-sm text-muted-foreground">It may have been deleted. Otherwise check your connection, then try again.</p>
        <div className="mt-4 flex gap-2">
            <Button variant="outline" size="sm" asChild><Link href="/credentials">All credentials</Link></Button>
            <Button variant="outline" size="sm" onClick={() => window.location.reload()}>Try again</Button>
        </div>
    </div>
)
