"use client"

import { Suspense, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ErrorBoundary } from "react-error-boundary"
import {
    ArrowRightIcon, ChevronRightIcon, KeyRoundIcon, Loader2Icon, MoreHorizontalIcon, PencilIcon, PlusIcon, SearchIcon, SearchXIcon,
    ShieldCheckIcon, Trash2Icon, XIcon,
} from "lucide-react"
import { ErrorState } from "@/components/error/error-state"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Kbd } from "@/components/ui/kbd"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { useEntitySearch } from "@/hooks/use-entity-search"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { useFilesIn } from "@/features/documents/hooks/use-files-in"
import { useCodebasesIn } from "@/features/codebases/hooks/use-codebases-in"
import { useKeeperIn } from "@/features/keeper/hooks/use-keeper-in"
import { useMoneyIn } from "@/features/money/hooks/use-money-in"
import { useQuestsIn } from "@/features/quests/hooks/use-quests-in"
import { usePikaUses } from "@/features/pika/hooks/use-pika-uses"
import { listed } from "@/features/pika/lib/describe"
import { CATEGORY_LABELS, CREDENTIAL_CATEGORIES, CREDENTIAL_TYPES, canCheck, isAppCredential, isWebhookCredential, nounOf, secretWord } from "../credential-types"
import type { CredentialType } from "@/lib/generated/prisma/enums"
import { useSuspenseCredentials } from "../hooks/use-credentials"
import { useCredentialsParams, useShownCredentialsParams } from "../hooks/use-credentials-params"
import { ServiceCard } from "./credential-gallery"
import { CredentialTile } from "./credential-logo"
import { DeleteCredentialDialog } from "./delete-credential-dialog"
import { CheckButton, CheckResult, useKeyCheck } from "./key-check"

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
                    The keys, apps and webhooks that your steps and Pika use. Save each one once, and use it anywhere.
                </p>
            </div>
            <Button asChild>
                <Link href="/credentials/new"><PlusIcon className="size-4" />New credential</Link>
            </Button>
        </header>
        <CredentialsToolbar />
        <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
                <KindFilter />
            </Suspense>
        </ErrorBoundary>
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
                    placeholder="Search by name or service"
                    aria-label="Search credentials by name or service"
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

/** The kinds of services they have something saved for. Nothing to choose from with only one. */
function KindFilter() {
    const { data } = useSuspenseCredentials()
    const [params, setParams] = useCredentialsParams()
    const kinds = CREDENTIAL_CATEGORIES.map((kind) => ({
        kind,
        count: Object.entries(data.owned).reduce((total, [type, count]) => CREDENTIAL_TYPES[type as CredentialType].category === kind ? total + count : total, 0),
    })).filter(({ count, kind }) => count > 0 || kind === params.kind)
    if (kinds.length < 2 && !params.kind) return null
    return (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kinds of services" data-pika="free">
            {[{ kind: null, count: data.allCount }, ...kinds].map(({ kind, count }) => (
                <button
                    key={kind ?? "all"}
                    type="button"
                    aria-pressed={params.kind === kind}
                    onClick={() => setParams({ kind, page: 1 })}
                    className={cn(
                        "rounded-full border px-3 py-1 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                        params.kind === kind ? "border-primary bg-primary/10 font-medium hover:bg-primary/10" : "bg-card text-muted-foreground",
                    )}
                >
                    {kind ? CATEGORY_LABELS[kind] : "All"} <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
                </button>
            ))}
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
    const filtered = Boolean(shown.search || shown.kind)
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
                <p className="mt-3 font-medium">
                    {shown.search ? <>No credential matches &ldquo;{shown.search}&rdquo;{shown.kind ? ` in ${CATEGORY_LABELS[shown.kind]}` : ""}</>
                        : shown.kind ? `Nothing saved for ${CATEGORY_LABELS[shown.kind]} yet` : "Nothing on this page"}
                </p>
                {shown.search && <p className="mt-1 text-sm text-muted-foreground">Search looks at names and services. Check the spelling, or search for part of it.</p>}
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setParams({ search: "", kind: null, page: 1 })}>Show all credentials</Button>
                    <Button size="sm" asChild><Link href="/credentials/new"><PlusIcon />New credential</Link></Button>
                </div>
            </div>
        )
    }

    return (
        <div className="space-y-6">
            <div data-pika="private" className={cn(GRID, "transition-opacity", updating && "opacity-60")} aria-busy={updating}>
                {data.items.map((credential) => <CredentialCard key={credential.id} credential={credential} />)}
            </div>
            {!filtered && !data.hasNextPage && <AddAnother owned={data.owned} />}
        </div>
    )
}

/** Free to start with, and useful early on. */
const SUGGESTED: CredentialType[] = ["GEMINI", "GROQ", "ELEVENLABS", "TELEGRAM_BOT", "NOTION", "DISCORD_WEBHOOK", "YOUTUBE", "GITHUB", "OPENROUTER", "SUPABASE"]

/** A few services they don't have yet, and the way to all of them. */
function AddAnother({ owned }: { owned: Partial<Record<CredentialType, number>> }) {
    const types = SUGGESTED.filter((type) => !owned[type]).slice(0, 3)
    if (!types.length) return null
    return (
        <section className="border-t pt-5" aria-label="Connect another service">
            <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-sm font-medium">Connect another</h2>
                <Link href="/credentials/new" className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
                    All {Object.keys(CREDENTIAL_TYPES).length} services<ArrowRightIcon className="size-3.5" />
                </Link>
            </div>
            <div className={cn(GRID, "mt-3 gap-2")}>
                {types.map((type) => <ServiceCard key={type} type={type} href={`/credentials/new?type=${type}`} />)}
            </div>
        </section>
    )
}

function UsageLine({ credential }: { credential: CredentialSummary }) {
    const pika = usePikaUses(credential.id)
    const files = useFilesIn(credential)
    const hasQuests = useQuestsIn(credential)
    const hasCodebases = useCodebasesIn(credential)
    const hasKeeper = useKeeperIn(credential)
    const hasMoney = useMoneyIn(credential)
    const { steps, workflows } = credential.usage
    const { pages, instagram, profiles } = credential.connected
    const used = steps ? ` · used by ${plural(steps, "step")}` : ""
    const inSteps = steps ? `${plural(steps, "step")}${workflows > 1 ? ` in ${workflows} workflows` : ""}` : ""
    const [active, text] = credential.type === "META_APP"
        ? [pages > 0, `${pages ? `${plural(pages, "Page")}${instagram ? ` · ${instagram} Instagram` : ""} connected` : "No Pages connected yet"}${used}`]
        : credential.type === "LINKEDIN_APP"
        ? [profiles > 0, `${profiles ? `${plural(profiles, "profile")} connected` : "No profile connected yet"}${used}`]
        : credential.type === "VECTOR_DB"
        ? [hasQuests || hasMoney || hasKeeper || hasCodebases || files > 0, hasQuests || hasMoney || hasKeeper || hasCodebases || files ? `Holds ${listed([hasQuests ? "your quests" : "", hasMoney ? "your payments" : "", hasKeeper ? "your vault" : "", hasCodebases ? "your codebases" : "", files ? plural(files, "file") : ""].filter(Boolean))}` : "Nothing in it yet"]
        : [steps > 0 || pika.length > 0, pika.length || inSteps ? `Used by ${listed([pika.length ? "Pika" : "", inSteps].filter(Boolean))}` : "Not used yet"]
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
    const pika = usePikaUses(credential.id)
    const files = useFilesIn(credential)
    const hasQuests = useQuestsIn(credential)
    const hasCodebases = useCodebasesIn(credential)
    const hasKeeper = useKeeperIn(credential)
    const hasMoney = useMoneyIn(credential)
    const check = useKeyCheck(credential.id)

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

            <p data-pika="secret" className="mt-3 mb-3 truncate font-mono text-xs text-muted-foreground" title={isAppCredential(credential.type) ? "The app's ID. It is public, unlike its secret." : isWebhookCredential(credential.type) ? "The webhook's host and the end of its address" : "The start and end of the key"}>
                {credential.type === "META_APP" ? (appId ? `App ID ${appId}` : "App ID missing")
                    : credential.type === "LINKEDIN_APP" ? (appId ? `Client ID ${appId}` : "Client ID missing")
                        : hint ?? `Saved ${secretWord(credential.type)}`}
            </p>

            <div className="mt-auto border-t pt-3 text-xs">
                <div className="flex min-h-7 items-center justify-between gap-3">
                    <UsageLine credential={credential} />
                    {/* Above the card's own link. */}
                    <span className="relative z-10 shrink-0 text-muted-foreground">
                        {canCheck(credential.type) ? <CheckButton check={check} name={credential.name} /> : <>Updated <RelativeTime date={credential.updatedAt} /></>}
                    </span>
                </div>
                <CheckResult check={check} className="pt-2" />
            </div>

            <DeleteCredentialDialog
                credential={credential}
                steps={credential.usage.steps}
                pika={pika.length > 0}
                files={files}
                quests={hasQuests}
                keeper={hasKeeper}
                money={hasMoney}
                codebases={hasCodebases}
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
            <h2 className="mt-5 text-lg font-semibold tracking-tight">Connect your first service</h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">
                A credential is a key that another service gives you, so Clock Work can use your account there. These are free to start with, and each page shows how to get one.
            </p>
            <div className="mx-auto mt-6 grid max-w-3xl grid-cols-1 gap-2 text-left sm:grid-cols-2 lg:grid-cols-3">
                {SUGGESTED.slice(0, 6).map((type) => <ServiceCard key={type} type={type} href={`/credentials/new?type=${type}`} />)}
            </div>
            <Button variant="outline" className="mt-6" asChild>
                <Link href="/credentials/new">All {Object.keys(CREDENTIAL_TYPES).length} services<ArrowRightIcon /></Link>
            </Button>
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
    <ErrorState
        title="This could not be loaded"
        actions={<Button variant="outline" size="sm" asChild><Link href="/credentials">All credentials</Link></Button>}
    />
)
