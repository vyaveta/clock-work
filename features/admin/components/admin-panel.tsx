"use client"

import { Suspense, useState, type FormEvent } from "react"
import { ErrorBoundary } from "react-error-boundary"
import type { inferRouterOutputs } from "@trpc/server"
import {
    BanIcon, FileTextIcon, GaugeIcon, LinkIcon, Loader2Icon, MoreHorizontalIcon, RotateCcwIcon, SearchIcon, SearchXIcon,
    ShieldCheckIcon, UserPlusIcon, UsersIcon, WorkflowIcon, type LucideIcon,
} from "lucide-react"
import { ErrorState } from "@/components/error/error-state"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { UserAvatar } from "@/components/user-avatar"
import { cn } from "@/lib/utils"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { PLAN_TAG } from "@/features/billing/copy"
import { FILE_NUMBER_RANGES, type FileNumbers } from "@/features/documents/limits"
import { MAX_EXECUTION_LIMIT, NO_LIMIT, formatCount, proLimits, type LimitDefaults } from "@/features/executions/limits"
import type { AppRouter } from "@/trpc/routers/_app"
import { MAX_ACCOUNT_LIMIT } from "../limits"
import {
    useCreateAccount, useNewInvite, useSetAccountLimit, useSetExecutionDefaults, useSetFileLimits, useSuspenseAdminOverview, useUnbanUser,
} from "../hooks/use-admin"
import { BanDialog, ExecutionLimitsDialog, FileLimitsDialog, InviteLinkDialog, inviteUrl, type InviteLink } from "./account-dialogs"
import { AdminTabs } from "./admin-tabs"

type Overview = inferRouterOutputs<AppRouter>["admin"]["overview"]
type Account = Overview["users"][number]

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PROVIDERS: Record<string, string> = { credential: "Email", google: "Google", github: "GitHub" }
const COLUMNS = "@4xl:grid-cols-[minmax(0,1fr)_5.5rem_10rem_7rem_10rem_2.25rem]"

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`

/* ---------- Page frame ---------- */

export const AdminPanel = () => (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <header className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Decide who can use Clock Work. You see each account and how many workflows and files it has, never what&apos;s inside them.
            </p>
        </header>
        <AdminTabs />
        <ErrorBoundary fallback={<ErrorState compact title="The admin panel couldn't load" />}>
            <Suspense fallback={<AdminLoading />}>
                <AdminDashboard />
            </Suspense>
        </ErrorBoundary>
    </div>
)

function AdminDashboard() {
    const { data } = useSuspenseAdminOverview()
    const { accountLimit, executionLimits, fileLimits, stats } = data
    // A dialog keeps its content while it closes, so the data and the open state are kept apart.
    const [invite, setInvite] = useState<InviteLink | null>(null)
    const [inviteOpen, setInviteOpen] = useState(false)
    const [banning, setBanning] = useState<Account | null>(null)
    const [banOpen, setBanOpen] = useState(false)
    const [limiting, setLimiting] = useState<Account | null>(null)
    const [limitsOpen, setLimitsOpen] = useState(false)
    const [filing, setFiling] = useState<Account | null>(null)
    const [filesOpen, setFilesOpen] = useState(false)

    const showInvite = (link: InviteLink) => {
        setInvite(link)
        setInviteOpen(true)
    }
    const askBan = (account: Account) => {
        setBanning(account)
        setBanOpen(true)
    }
    const askLimits = (account: Account) => {
        setLimiting(account)
        setLimitsOpen(true)
    }
    const askFiles = (account: Account) => {
        setFiling(account)
        setFilesOpen(true)
    }

    return (
        <>
            <AdminStats limit={accountLimit} stats={stats} />
            <div className="grid gap-4 lg:grid-cols-2">
                <AccountLimitCard limit={accountLimit} used={stats.members} />
                <CreateAccountCard full={stats.members >= accountLimit} onCreated={showInvite} />
                <ExecutionLimitsCard defaults={executionLimits.defaults} custom={executionLimits.customAccounts} />
                <FileLimitsCard everyone={fileLimits.everyone} custom={fileLimits.customAccounts} />
            </div>
            <AccountsList accounts={data.users} onInvite={showInvite} onBan={askBan} onLimits={askLimits} onFiles={askFiles} />
            <InviteLinkDialog invite={invite} open={inviteOpen} onOpenChange={setInviteOpen} />
            <BanDialog user={banning} open={banOpen} onOpenChange={setBanOpen} />
            <ExecutionLimitsDialog account={limiting} defaults={executionLimits.defaults} open={limitsOpen} onOpenChange={setLimitsOpen} />
            <FileLimitsDialog account={filing} everyone={fileLimits.everyone} open={filesOpen} onOpenChange={setFilesOpen} />
        </>
    )
}

/* ---------- At a glance ---------- */

function Stat({ icon: Icon, label, value, hint, tone }: {
    icon: LucideIcon; label: string; value: string | number; hint: string; tone?: string
}) {
    return (
        <div className="rounded-xl border bg-card px-4 py-3">
            <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground">{label}</p>
                <Icon className={cn("size-4 text-muted-foreground/70", tone)} />
            </div>
            <p className={cn("mt-1.5 text-2xl font-semibold tracking-tight tabular-nums", tone)}>{value}</p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p>
        </div>
    )
}

function AdminStats({ limit, stats }: { limit: number; stats: Overview["stats"] }) {
    const left = Math.max(0, limit - stats.members)
    return (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
                icon={UsersIcon}
                label="Accounts used"
                value={`${stats.members} of ${limit}`}
                hint={left ? `${plural(left, "sign-up")} left` : "Sign-ups are closed"}
                tone={left ? undefined : "text-amber-700 dark:text-amber-400"}
            />
            <Stat icon={WorkflowIcon} label="Workflows" value={stats.workflows} hint="Across all accounts" />
            <Stat icon={BanIcon} label="Banned" value={stats.banned} hint={stats.banned ? "Locked out, runs stopped" : "Nobody is banned"} />
            <Stat icon={ShieldCheckIcon} label="Admins" value={stats.admins} hint="Outside the limit" />
        </div>
    )
}

/* ---------- Account limit ---------- */

function AccountLimitCard({ limit, used }: { limit: number; used: number }) {
    const save = useSetAccountLimit()
    const [value, setValue] = useState(String(limit))
    // The limit can change elsewhere (creating an account raises it); the field follows.
    const [shownLimit, setShownLimit] = useState(limit)
    if (limit !== shownLimit) {
        setShownLimit(limit)
        setValue(String(limit))
    }

    const next = Number(value)
    const valid = value.trim() !== "" && Number.isInteger(next) && next >= 0 && next <= MAX_ACCOUNT_LIMIT
    const changed = valid && next !== limit
    const left = Math.max(0, limit - used)

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (changed) save.mutate({ limit: next })
    }

    return (
        <section className="flex flex-col rounded-xl border bg-card p-5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2 className="font-medium">Account limit</h2>
                <Badge variant={left ? "secondary" : "destructive"}>{left ? "Sign-ups open" : "Sign-ups closed"}</Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
                How many accounts can exist before sign-ups close. Admins don&apos;t count; banned accounts do.
            </p>
            <div className="mt-4 space-y-1.5">
                <Progress value={limit ? Math.min(100, (used / limit) * 100) : 100} aria-label="Accounts used" />
                <p className="text-xs text-muted-foreground tabular-nums">
                    {used} of {limit} used · {left ? `${left} more can sign up` : "new sign-ups are refused"}
                </p>
            </div>
            <form onSubmit={submit} className="mt-auto flex flex-wrap items-end gap-2 pt-5">
                <Field className="w-32">
                    <FieldLabel htmlFor="account-limit">Limit</FieldLabel>
                    <Input
                        id="account-limit"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={MAX_ACCOUNT_LIMIT}
                        step={1}
                        value={value}
                        onChange={(event) => setValue(event.target.value)}
                        aria-invalid={!valid}
                    />
                </Field>
                <Button type="submit" disabled={!changed || save.isPending}>
                    {save.isPending && <Loader2Icon className="size-4 animate-spin" />}
                    Save limit
                </Button>
            </form>
            {!valid && <p className="mt-2 text-xs text-destructive">Enter a whole number from 0 to {MAX_ACCOUNT_LIMIT.toLocaleString("en")}.</p>}
            {changed && next < used && (
                <p className="mt-2 text-xs text-muted-foreground">
                    That&apos;s fewer than the {used} accounts that exist. Nobody is removed; sign-ups just stay closed.
                </p>
            )}
        </section>
    )
}

/* ---------- Create an account ---------- */

function CreateAccountCard({ full, onCreated }: { full: boolean; onCreated: (invite: InviteLink) => void }) {
    const create = useCreateAccount()
    const [name, setName] = useState("")
    const [email, setEmail] = useState("")
    const [errors, setErrors] = useState<{ name?: string; email?: string }>({})

    const submit = (event: FormEvent) => {
        event.preventDefault()
        const next = {
            name: name.trim() ? undefined : "Enter their name.",
            email: EMAIL.test(email.trim()) ? undefined : "Enter a valid email address.",
        }
        setErrors(next)
        if (next.name || next.email) return
        create.mutate({ name: name.trim(), email: email.trim() }, {
            onSuccess: (result) => {
                setName("")
                setEmail("")
                onCreated({ name: result.user.name, email: result.user.email, url: inviteUrl(result.token), token: result.token, expiresAt: result.expiresAt, created: true })
            },
            onError: (error) => {
                const field = error.data?.field
                if (field === "name" || field === "email") setErrors({ [field]: error.message })
            },
        })
    }

    return (
        <section className="flex flex-col rounded-xl border bg-card p-5">
            <h2 className="font-medium">Create an account</h2>
            <p className="mt-1 text-sm text-muted-foreground">
                {full ? "Sign-ups are closed, but you can still let someone in. " : "Let someone in yourself. "}
                You get a link to email or send them, where they choose their own password, so you never know it.
            </p>
            <form onSubmit={submit} noValidate className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field data-invalid={!!errors.name || undefined}>
                    <FieldLabel htmlFor="new-account-name">Name</FieldLabel>
                    <Input
                        id="new-account-name"
                        value={name}
                        onChange={(event) => { setName(event.target.value); setErrors((current) => ({ ...current, name: undefined })) }}
                        autoComplete="off"
                        maxLength={100}
                        aria-invalid={!!errors.name}
                        disabled={create.isPending}
                    />
                    {errors.name && <FieldError>{errors.name}</FieldError>}
                </Field>
                <Field data-invalid={!!errors.email || undefined}>
                    <FieldLabel htmlFor="new-account-email">Email</FieldLabel>
                    <Input
                        id="new-account-email"
                        type="email"
                        value={email}
                        onChange={(event) => { setEmail(event.target.value); setErrors((current) => ({ ...current, email: undefined })) }}
                        autoComplete="off"
                        placeholder="them@example.com"
                        aria-invalid={!!errors.email}
                        disabled={create.isPending}
                    />
                    {errors.email && <FieldError>{errors.email}</FieldError>}
                </Field>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:col-span-2">
                    <Button type="submit" disabled={create.isPending}>
                        {create.isPending ? <Loader2Icon className="size-4 animate-spin" /> : <UserPlusIcon className="size-4" />}
                        Create account
                    </Button>
                    <p className="text-xs text-muted-foreground">The limit goes up by one, so it never takes a sign-up slot.</p>
                </div>
            </form>
        </section>
    )
}

/* ---------- Execution limits ---------- */

/** "10 a day · no monthly limit" */
const limitsSummary = (defaults: { daily: number; monthly: number }) => [
    defaults.daily < 0 ? "no daily limit" : `${formatCount(defaults.daily)} a day`,
    defaults.monthly < 0 ? "no monthly limit" : `${formatCount(defaults.monthly)} a month`,
].join(" · ")

/** What a field holds while it is edited: the typed text, or "No limit". */
type LimitInput = { text: string; off: boolean }
const fromSaved = (saved: number): LimitInput => ({ text: saved < 0 ? "" : String(saved), off: saved < 0 })
/** The numbers a field takes. */
type Range = { least: number; most: number }
const RUNS: Range = { least: 0, most: MAX_EXECUTION_LIMIT }
/** What to save for a field: a number, -1 for no limit, or null while the typed text is not a whole number in range. */
function savedLimit(field: LimitInput, { least, most }: Range = RUNS) {
    if (field.off) return NO_LIMIT
    const number = Number(field.text)
    return field.text.trim() !== "" && Number.isInteger(number) && number >= least && number <= most ? number : null
}

/** A number, or "No limit" (saved as -1). `text` is what is typed; `off` is the checkbox. */
function LimitField({ id, label, text, off, onText, onOff, disabled, range = RUNS }: {
    id: string; label: string; text: string; off: boolean; disabled: boolean; range?: Range
    onText: (text: string) => void; onOff: (off: boolean) => void
}) {
    const invalid = savedLimit({ text, off }, range) === null
    return (
        <Field data-invalid={invalid || undefined} className="w-auto">
            <FieldLabel htmlFor={id}>{label}</FieldLabel>
            <div className="flex items-center gap-3">
                <Input
                    id={id}
                    type="number"
                    inputMode="numeric"
                    min={range.least}
                    max={range.most}
                    step={1}
                    value={off ? "" : text}
                    placeholder={off ? "No limit" : undefined}
                    onChange={(event) => onText(event.target.value)}
                    disabled={off || disabled}
                    aria-invalid={invalid}
                    className="w-32"
                />
                <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={off} onCheckedChange={(next) => onOff(next === true)} disabled={disabled} />
                    No limit
                </label>
            </div>
            {invalid && <FieldError>Enter a whole number from {range.least} to {formatCount(range.most)}, or choose No limit.</FieldError>}
        </Field>
    )
}

function ExecutionLimitsCard({ defaults, custom }: { defaults: Required<LimitDefaults>; custom: number }) {
    const save = useSetExecutionDefaults()
    const [daily, setDaily] = useState(fromSaved(defaults.daily))
    const [monthly, setMonthly] = useState(fromSaved(defaults.monthly))
    const [proDaily, setProDaily] = useState(fromSaved(defaults.proDaily))
    const [proMonthly, setProMonthly] = useState(fromSaved(defaults.proMonthly))
    const [replaceCustom, setReplaceCustom] = useState(false)
    // The numbers can change elsewhere (another admin, or after saving); the fields follow.
    const [shown, setShown] = useState(defaults)
    if (defaults.daily !== shown.daily || defaults.monthly !== shown.monthly || defaults.proDaily !== shown.proDaily || defaults.proMonthly !== shown.proMonthly) {
        setShown(defaults)
        setDaily(fromSaved(defaults.daily))
        setMonthly(fromSaved(defaults.monthly))
        setProDaily(fromSaved(defaults.proDaily))
        setProMonthly(fromSaved(defaults.proMonthly))
    }

    const nextDaily = savedLimit(daily)
    const nextMonthly = savedLimit(monthly)
    const nextProDaily = savedLimit(proDaily)
    const nextProMonthly = savedLimit(proMonthly)
    const valid = nextDaily !== null && nextMonthly !== null && nextProDaily !== null && nextProMonthly !== null
    const changed = valid && (
        nextDaily !== defaults.daily || nextMonthly !== defaults.monthly
        || nextProDaily !== defaults.proDaily || nextProMonthly !== defaults.proMonthly
        || (replaceCustom && custom > 0)
    )
    const stopsEveryone = nextDaily === 0 || nextMonthly === 0
    // Paying never makes things worse: where Pro is typed lower than free, free's number is what Pro accounts get.
    const proGets = valid ? proLimits({ daily: nextDaily, monthly: nextMonthly, proDaily: nextProDaily, proMonthly: nextProMonthly }) : null
    const raised = proGets !== null && (proGets.daily !== nextProDaily || proGets.monthly !== nextProMonthly)

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (!changed || nextDaily === null || nextMonthly === null || nextProDaily === null || nextProMonthly === null) return
        save.mutate({ daily: nextDaily, monthly: nextMonthly, proDaily: nextProDaily, proMonthly: nextProMonthly, replaceCustom }, { onSuccess: () => setReplaceCustom(false) })
    }

    return (
        <section className="rounded-xl border bg-card p-5 lg:col-span-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2 className="font-medium">Execution limits</h2>
                <Badge variant="secondary">Free: {limitsSummary(defaults)}</Badge>
                <Badge variant="secondary">Pro: {limitsSummary(proLimits(defaults))}</Badge>
            </div>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
                How many times a person&apos;s workflows may run. A day and a month are counted in UTC, and a loop counts as one run.
                Admins are never limited. Triggers that fire after the limit is reached, such as schedules and webhooks, are skipped.
                Accounts on the Pro plan follow the Pro numbers. You can give any account its own limits from its menu below.
            </p>
            <form onSubmit={submit} noValidate className="mt-4 space-y-5">
                <fieldset className="flex flex-wrap items-start gap-x-8 gap-y-4">
                    <legend className="mb-3 text-sm font-medium">Free accounts</legend>
                    <LimitField id="daily-executions" label="Per day" text={daily.text} off={daily.off} disabled={save.isPending}
                        onText={(text) => setDaily((current) => ({ ...current, text }))} onOff={(off) => setDaily((current) => ({ ...current, off }))} />
                    <LimitField id="monthly-executions" label="Per month" text={monthly.text} off={monthly.off} disabled={save.isPending}
                        onText={(text) => setMonthly((current) => ({ ...current, text }))} onOff={(off) => setMonthly((current) => ({ ...current, off }))} />
                </fieldset>
                <fieldset className="flex flex-wrap items-start gap-x-8 gap-y-4">
                    <legend className="mb-3 text-sm font-medium">Pro accounts</legend>
                    <LimitField id="pro-daily-executions" label="Per day" text={proDaily.text} off={proDaily.off} disabled={save.isPending}
                        onText={(text) => setProDaily((current) => ({ ...current, text }))} onOff={(off) => setProDaily((current) => ({ ...current, off }))} />
                    <LimitField id="pro-monthly-executions" label="Per month" text={proMonthly.text} off={proMonthly.off} disabled={save.isPending}
                        onText={(text) => setProMonthly((current) => ({ ...current, text }))} onOff={(off) => setProMonthly((current) => ({ ...current, off }))} />
                </fieldset>
                {raised && proGets && (
                    <p className="text-xs text-muted-foreground">
                        Pro accounts always get at least what free accounts get, so they will get{" "}
                        {limitsSummary(proGets)}.
                    </p>
                )}
                <Button type="submit" disabled={!changed || save.isPending}>
                    {save.isPending && <Loader2Icon className="size-4 animate-spin" />}
                    Save limits
                </Button>
            </form>
            <ReplaceCustom custom={custom} checked={replaceCustom} onChange={setReplaceCustom} disabled={save.isPending} />
            {stopsEveryone && (
                <p className="mt-3 text-xs text-amber-700 dark:text-amber-400">
                    A limit of 0 stops every workflow of the accounts that follow it, until you change it back.
                </p>
            )}
        </section>
    )
}

/** Offered once accounts have limits of their own: whether the numbers for everyone take their place. */
function ReplaceCustom({ custom, checked, onChange, disabled }: {
    custom: number; checked: boolean; disabled: boolean
    onChange: (checked: boolean) => void
}) {
    if (!custom) return null
    return (
        <label className="mt-4 flex max-w-3xl items-start gap-2 text-sm">
            <Checkbox checked={checked} onCheckedChange={(next) => onChange(next === true)} disabled={disabled} className="mt-0.5" />
            <span>
                Also remove the limits set for {plural(custom, "account")}, so these numbers apply to everyone.
                <span className="block text-xs text-muted-foreground">Without this, accounts with their own limits keep them.</span>
            </span>
        </label>
    )
}

/* ---------- File limits ---------- */

/** "10 files · 50 pages each" */
const filesSummary = ({ files, pages }: FileNumbers) => [
    files < 0 ? "any number of files" : `${formatCount(files)} ${files === 1 ? "file" : "files"}`,
    pages < 0 ? "any length" : `${formatCount(pages)} ${pages === 1 ? "page" : "pages"} each`,
].join(" · ")

/** How many files anyone may keep to talk to Pika about, and how many pages each may have. */
function FileLimitsCard({ everyone, custom }: { everyone: FileNumbers; custom: number }) {
    const save = useSetFileLimits()
    const [files, setFiles] = useState(fromSaved(everyone.files))
    const [pages, setPages] = useState(fromSaved(everyone.pages))
    const [replaceCustom, setReplaceCustom] = useState(false)
    // The numbers can change elsewhere (another admin, or after saving); the fields follow.
    const [shown, setShown] = useState(everyone)
    if (everyone.files !== shown.files || everyone.pages !== shown.pages) {
        setShown(everyone)
        setFiles(fromSaved(everyone.files))
        setPages(fromSaved(everyone.pages))
    }

    const nextFiles = savedLimit(files, FILE_NUMBER_RANGES.files)
    const nextPages = savedLimit(pages, FILE_NUMBER_RANGES.pages)
    const changed = nextFiles !== null && nextPages !== null
        && (nextFiles !== everyone.files || nextPages !== everyone.pages || (replaceCustom && custom > 0))

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (!changed) return
        save.mutate({ files: nextFiles, pages: nextPages, replaceCustom }, { onSuccess: () => setReplaceCustom(false) })
    }

    return (
        <section className="rounded-xl border bg-card p-5 lg:col-span-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2 className="font-medium">File limits</h2>
                <Badge variant="secondary">{filesSummary(everyone)}</Badge>
            </div>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
                How many PDF and Word files a person can keep to talk to Pika about in the Learning campaign, and how long each may be.
                Removing a file makes room for another. Files that are there already stay when you lower a limit.
                Admins are never limited. You can give any account its own limits from its menu below.
            </p>
            <form onSubmit={submit} noValidate className="mt-4 space-y-5">
                <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
                    <LimitField id="most-files" label="Files per account" text={files.text} off={files.off} disabled={save.isPending} range={FILE_NUMBER_RANGES.files}
                        onText={(text) => setFiles((current) => ({ ...current, text }))} onOff={(off) => setFiles((current) => ({ ...current, off }))} />
                    <LimitField id="most-pages" label="Pages in one file" text={pages.text} off={pages.off} disabled={save.isPending} range={FILE_NUMBER_RANGES.pages}
                        onText={(text) => setPages((current) => ({ ...current, text }))} onOff={(off) => setPages((current) => ({ ...current, off }))} />
                </div>
                <Button type="submit" disabled={!changed || save.isPending}>
                    {save.isPending && <Loader2Icon className="size-4 animate-spin" />}
                    Save limits
                </Button>
            </form>
            <ReplaceCustom custom={custom} checked={replaceCustom} onChange={setReplaceCustom} disabled={save.isPending} />
            {nextFiles === 0 && (
                <p className="mt-3 text-xs text-amber-700 dark:text-amber-400">
                    With 0, nobody who follows these numbers can add a file. They can still talk about the ones they have.
                </p>
            )}
        </section>
    )
}

/* ---------- Accounts ---------- */

function AccountsList({ accounts, onInvite, onBan, onLimits, onFiles }: {
    accounts: Account[]
    onInvite: (invite: InviteLink) => void
    onBan: (account: Account) => void
    onLimits: (account: Account) => void
    onFiles: (account: Account) => void
}) {
    const [query, setQuery] = useState("")
    const search = query.trim().toLowerCase()
    const shown = search
        ? accounts.filter((account) => account.name.toLowerCase().includes(search) || account.email.toLowerCase().includes(search))
        : accounts

    return (
        <section className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h2 className="font-medium">Accounts</h2>
                    <p className="text-sm text-muted-foreground">{plural(accounts.length, "account")}, newest first</p>
                </div>
                <div className="relative w-full sm:w-72">
                    <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Search by name or email"
                        aria-label="Search accounts"
                        className="pl-8"
                    />
                </div>
            </div>
            <div className="@container overflow-hidden rounded-xl border bg-card">
                <div className={cn("hidden gap-4 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground @4xl:grid", COLUMNS)}>
                    <span>Account</span>
                    <span className="text-right">Workflows</span>
                    <span>Executions</span>
                    <span>Joined</span>
                    <span>Status</span>
                    <span className="sr-only">Actions</span>
                </div>
                {shown.length ? (
                    <ul data-pika="private" className="divide-y">
                        {shown.map((account) => <AccountRow key={account.id} account={account} onInvite={onInvite} onBan={onBan} onLimits={onLimits} onFiles={onFiles} />)}
                    </ul>
                ) : (
                    <div className="flex flex-col items-center px-6 py-12 text-center">
                        <SearchXIcon className="size-5 text-muted-foreground" />
                        <p className="mt-2 text-sm font-medium">No account matches “{query.trim()}”</p>
                        <p className="mt-1 text-xs text-muted-foreground">Search looks at names and email addresses.</p>
                    </div>
                )}
            </div>
        </section>
    )
}

function StatusBadge({ account }: { account: Account }) {
    if (account.banned) return <Badge variant="destructive">Banned</Badge>
    if (account.invitePending) return <Badge variant="outline">Invite pending</Badge>
    return <Badge variant="secondary">Active</Badge>
}

/** The badge and one line of detail: when and why a ban happened, or how the account signs in. */
function StatusCell({ account }: { account: Account }) {
    const detail = account.banned
        ? account.banReason || "No reason given"
        : account.invitePending
            ? "No password yet"
            : account.signIn.map((provider) => PROVIDERS[provider] ?? provider).join(" · ")
    return (
        <div className="min-w-0 space-y-0.5">
            <StatusBadge account={account} />
            <p className="truncate text-xs text-muted-foreground" title={detail}>
                {account.banned && account.bannedAt ? <><RelativeTime date={account.bannedAt} />: </> : null}
                {detail}
            </p>
        </div>
    )
}

/** Runs started today and this month, against the account's limits (an admin has none). */
function ExecutionsCell({ account }: { account: Account }) {
    const { today, month, dailyLimit, monthlyLimit } = account.executions
    const admin = account.role === "ADMIN"
    const full = dailyLimit !== null && today >= dailyLimit
    const custom = account.dailyExecutionLimit !== null || account.monthlyExecutionLimit !== null
    const tag = admin ? "No limits" : custom ? "Own limits" : null
    return (
        <div className="min-w-0 space-y-0.5 text-sm tabular-nums">
            <p className="flex items-baseline gap-1.5">
                <span className={cn("min-w-0 truncate", full && "font-medium text-amber-700 dark:text-amber-400")}>
                    {formatCount(today)}
                    {dailyLimit !== null && <span className={full ? undefined : "text-muted-foreground"}> / {formatCount(dailyLimit)}</span>}
                    <span className="text-xs font-normal text-muted-foreground"> today</span>
                </span>
                {tag && <span className="shrink-0 rounded-sm bg-muted px-1 py-px text-[10px] leading-none font-medium text-muted-foreground">{tag}</span>}
            </p>
            <p className="truncate text-xs text-muted-foreground">{formatCount(month)}{monthlyLimit !== null ? ` / ${formatCount(monthlyLimit)}` : ""} this month</p>
        </div>
    )
}

/** "3 / 10 files" for someone who has files, or a limit of their own; nothing for anyone else. */
const filesText = ({ files: { count, limit, own } }: Account) =>
    count === null || (!count && !own) ? null : `${formatCount(count)}${limit === null ? "" : ` / ${formatCount(limit)}`} ${(limit ?? count) === 1 ? "file" : "files"}`

function AccountRow({ account, onInvite, onBan, onLimits, onFiles }: {
    account: Account
    onInvite: (invite: InviteLink) => void
    onBan: (account: Account) => void
    onLimits: (account: Account) => void
    onFiles: (account: Account) => void
}) {
    const admin = account.role === "ADMIN"
    const files = filesText(account)
    return (
        <li className={cn("grid grid-cols-[minmax(0,1fr)_2.25rem] items-center gap-x-4 px-4 py-3", COLUMNS, account.banned && "bg-destructive/[0.03]")}>
            <div className="flex min-w-0 items-center gap-3">
                <UserAvatar name={account.name} image={account.image} className="size-9" />
                <div className="min-w-0">
                    <p className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-medium">{account.name}</span>
                        {account.you && <Badge variant="secondary">You</Badge>}
                        {admin && <Badge variant="outline"><ShieldCheckIcon />Admin</Badge>}
                        {!admin && PLAN_TAG[account.plan.state] && (
                            <Badge variant={account.plan.state === "past_due" ? "destructive" : account.plan.name === "pro" ? "default" : "outline"}>
                                {PLAN_TAG[account.plan.state]}
                            </Badge>
                        )}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">{account.email}</p>
                    {/* Narrow screens fold the columns into one line. */}
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground @4xl:hidden">
                        <StatusBadge account={account} />
                        <span>{plural(account.workflows, "workflow")}</span>
                        {files && <span>· {files}</span>}
                        <span>· {formatCount(account.executions.today)}{account.executions.dailyLimit !== null ? ` of ${formatCount(account.executions.dailyLimit)}` : ""} runs today</span>
                        <span>· Joined <RelativeTime date={account.createdAt} /></span>
                    </div>
                </div>
            </div>
            <div className="hidden space-y-0.5 text-right text-sm tabular-nums @4xl:block">
                <p>{account.workflows}</p>
                {files && <p className="truncate text-xs text-muted-foreground">{files}</p>}
            </div>
            <div className="hidden min-w-0 @4xl:block"><ExecutionsCell account={account} /></div>
            <p className="hidden text-sm text-muted-foreground @4xl:block"><RelativeTime date={account.createdAt} /></p>
            <div className="hidden min-w-0 @4xl:block"><StatusCell account={account} /></div>
            <div className="flex justify-end">
                {/* Admins can't be banned and have no limits, so they have no actions. */}
                {!admin && <AccountActions account={account} onInvite={onInvite} onBan={onBan} onLimits={onLimits} onFiles={onFiles} />}
            </div>
        </li>
    )
}

function AccountActions({ account, onInvite, onBan, onLimits, onFiles }: {
    account: Account
    onInvite: (invite: InviteLink) => void
    onBan: (account: Account) => void
    onLimits: (account: Account) => void
    onFiles: (account: Account) => void
}) {
    const unban = useUnbanUser()
    const newInvite = useNewInvite()
    const busy = unban.isPending || newInvite.isPending

    const makeInvite = () => newInvite.mutate({ userId: account.id }, {
        onSuccess: (result) => onInvite({ name: result.user.name, email: result.user.email, url: inviteUrl(result.token), token: result.token, expiresAt: result.expiresAt, created: false }),
    })

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${account.name}`} disabled={busy}>
                    {busy ? <Loader2Icon className="size-4 animate-spin" /> : <MoreHorizontalIcon className="size-4" />}
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onSelect={() => onLimits(account)}>
                    <GaugeIcon />Execution limits…
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onFiles(account)}>
                    <FileTextIcon />File limits…
                </DropdownMenuItem>
                {account.invitePending && !account.banned && (
                    <DropdownMenuItem onSelect={makeInvite}>
                        <LinkIcon />New invite link
                    </DropdownMenuItem>
                )}
                {account.banned ? (
                    <DropdownMenuItem onSelect={() => unban.mutate({ userId: account.id })}>
                        <RotateCcwIcon />Unban
                    </DropdownMenuItem>
                ) : (
                    <DropdownMenuItem variant="destructive" onSelect={() => onBan(account)}>
                        <BanIcon />Ban…
                    </DropdownMenuItem>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}

/* ---------- Loading and errors ---------- */

function AdminLoading() {
    return (
        <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {Array.from({ length: 4 }, (_, index) => (
                    <div key={index} className="space-y-2.5 rounded-xl border bg-card px-4 py-3">
                        <Skeleton className="h-3 w-20" />
                        <Skeleton className="h-7 w-14" />
                        <Skeleton className="h-3 w-28" />
                    </div>
                ))}
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
                {Array.from({ length: 2 }, (_, index) => (
                    <div key={index} className="space-y-3 rounded-xl border bg-card p-5">
                        <Skeleton className="h-4 w-32" />
                        <Skeleton className="h-3 w-3/4" />
                        <Skeleton className="h-9 w-40" />
                    </div>
                ))}
            </div>
            <div className="divide-y rounded-xl border bg-card">
                {Array.from({ length: 3 }, (_, index) => (
                    <div key={index} className="flex items-center gap-3 px-4 py-3">
                        <Skeleton className="size-9 rounded-full" />
                        <div className="space-y-2">
                            <Skeleton className="h-3.5 w-32" />
                            <Skeleton className="h-3 w-48" />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    )
}
