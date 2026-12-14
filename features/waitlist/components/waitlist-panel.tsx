"use client"

import { Suspense, useState, type MouseEvent } from "react"
import { ErrorBoundary } from "react-error-boundary"
import type { inferRouterOutputs } from "@trpc/server"
import {
    AlertTriangleIcon, LinkIcon, ListPlusIcon, Loader2Icon, MailIcon, MoreHorizontalIcon, SendIcon, Trash2Icon,
} from "lucide-react"
import { toast } from "sonner"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { UserAvatar } from "@/components/user-avatar"
import { InviteLinkDialog, type InviteLink } from "@/features/admin/components/account-dialogs"
import { AdminTabs } from "@/features/admin/components/admin-tabs"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import type { GoogleAccess } from "@/features/google/actions"
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel"
import type { AppRouter } from "@/trpc/routers/_app"
import { useRemoveFromWaitlist, useSuspenseWaitlist, useWaitlistInvite } from "../hooks/use-waitlist"

type Entry = inferRouterOutputs<AppRouter>["waitlist"]["list"]["entries"][number]
type Filter = "waiting" | "invited" | "all"

/** Links to this computer only work on this computer. */
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|[^/:]+\.localhost)(:\d+)?$/i

export const WaitlistPanel = () => (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <header className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                People who asked for an account while sign-ups were closed. Inviting someone creates their account and raises the limit by one.
            </p>
        </header>
        <AdminTabs />
        <ErrorBoundary fallback={<LoadError />}>
            <Suspense fallback={<Loading />}>
                <Waitlist />
            </Suspense>
        </ErrorBoundary>
    </div>
)

function Waitlist() {
    const { data } = useSuspenseWaitlist()
    const { entries, origin } = data
    const [filter, setFilter] = useState<Filter>("waiting")
    const [access, setAccess] = useState<GoogleAccess | null>(null)
    // A dialog keeps its content while it closes, so the content and the open state are kept apart.
    const [emailing, setEmailing] = useState<Entry | null>(null)
    const [emailOpen, setEmailOpen] = useState(false)
    const [removing, setRemoving] = useState<Entry | null>(null)
    const [removeOpen, setRemoveOpen] = useState(false)
    const [link, setLink] = useState<InviteLink | null>(null)
    const [linkOpen, setLinkOpen] = useState(false)

    const showLink = (next: InviteLink) => {
        setLink(next)
        setLinkOpen(true)
    }

    const shown = entries.filter((entry) => filter === "all" || entry.status === filter)
    const filters = [
        { value: "waiting" as const, label: "Waiting", count: entries.filter((entry) => entry.status === "waiting").length },
        { value: "invited" as const, label: "Invited", count: entries.filter((entry) => entry.status === "invited").length },
        { value: "all" as const, label: "All", count: entries.length },
    ]

    return (
        <div className="space-y-4">
            <GoogleAccountPanel need="gmail" onAccess={setAccess} className="max-w-2xl" />

            <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={filter}
                onValueChange={(value) => { if (value) setFilter(value as Filter) }}
                aria-label="Show by status"
            >
                {filters.map((option) => (
                    <ToggleGroupItem key={option.value} value={option.value} className="px-3">
                        {option.label}
                        <span className="text-muted-foreground tabular-nums">{option.count}</span>
                    </ToggleGroupItem>
                ))}
            </ToggleGroup>

            {shown.length ? (
                <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                    {shown.map((entry) => (
                        <EntryRow
                            key={entry.id}
                            entry={entry}
                            onEmail={() => { setEmailing(entry); setEmailOpen(true) }}
                            onRemove={() => { setRemoving(entry); setRemoveOpen(true) }}
                            onLink={showLink}
                        />
                    ))}
                </ul>
            ) : (
                <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-14 text-center">
                    <ListPlusIcon className="size-5 text-muted-foreground" />
                    <p className="mt-2 text-sm font-medium">{entries.length ? "Nobody here" : "Nobody is waiting yet"}</p>
                    <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                        {entries.length
                            ? "Choose another filter to see the rest."
                            : "When sign-ups are closed, the sign-up page lets people join this list."}
                    </p>
                </div>
            )}

            <EmailDialog
                entry={emailing}
                open={emailOpen}
                onOpenChange={setEmailOpen}
                from={access?.gmail ? access.email : undefined}
                connected={!!access?.gmail}
                origin={origin}
                onProblem={showLink}
            />
            <RemoveDialog entry={removing} open={removeOpen} onOpenChange={setRemoveOpen} />
            <InviteLinkDialog invite={link} open={linkOpen} onOpenChange={setLinkOpen} />
        </div>
    )
}

const STATUS = {
    waiting: { label: "Waiting", variant: "outline" },
    invited: { label: "Invited", variant: "secondary" },
    joined: { label: "Joined", variant: "default" },
    banned: { label: "Banned", variant: "destructive" },
} as const

function EntryRow({ entry, onEmail, onRemove, onLink }: {
    entry: Entry
    onEmail: () => void
    onRemove: () => void
    onLink: (link: InviteLink) => void
}) {
    const invite = useWaitlistInvite()
    const open = entry.status === "waiting" || entry.status === "invited"
    const status = STATUS[entry.status]

    const getLink = () => invite.mutate({ id: entry.id, send: false }, {
        onSuccess: (result) => onLink({ name: result.name, email: result.email, url: result.url, token: result.token, expiresAt: result.expiresAt, created: result.created }),
    })

    return (
        <li className="flex flex-wrap items-start gap-x-4 gap-y-3 px-4 py-3">
            <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
                <UserAvatar name={entry.name} className="size-9" />
                <div className="min-w-0 space-y-1">
                    <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="min-w-0 font-medium wrap-anywhere">{entry.name}</span>
                        <Badge variant={status.variant}>{status.label}</Badge>
                    </p>
                    <p className="text-sm break-all text-muted-foreground">{entry.email}</p>
                    {entry.note && <p className="text-sm wrap-anywhere whitespace-pre-wrap">{entry.note}</p>}
                    <p className="text-xs text-muted-foreground">
                        Asked <RelativeTime date={entry.createdAt} />
                        {entry.status === "invited" && (entry.invitedAt ? <> · emailed <RelativeTime date={entry.invitedAt} /></> : " · not emailed yet")}
                    </p>
                </div>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-1">
                {open && (
                    <Button type="button" size="sm" variant={entry.status === "waiting" ? "default" : "outline"} onClick={onEmail}>
                        <MailIcon />{entry.status === "waiting" ? "Email invite" : "Email again"}
                    </Button>
                )}
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${entry.name}`} disabled={invite.isPending}>
                            {invite.isPending ? <Loader2Icon className="size-4 animate-spin" /> : <MoreHorizontalIcon className="size-4" />}
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                        {open && <DropdownMenuItem onSelect={getLink}><LinkIcon />Get invite link</DropdownMenuItem>}
                        <DropdownMenuItem variant="destructive" onSelect={onRemove}><Trash2Icon />Remove from list</DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
        </li>
    )
}

/** Shows what will be sent, to whom, before an email leaves the admin's Gmail. */
function EmailDialog({ entry, open, onOpenChange, from, connected, origin, onProblem }: {
    entry: Entry | null
    open: boolean
    onOpenChange: (open: boolean) => void
    from?: string | null
    connected: boolean
    origin: string
    /** The account was made but the email didn't go out: the link is shown instead. */
    onProblem: (link: InviteLink) => void
}) {
    const invite = useWaitlistInvite()

    const send = () => {
        if (!entry) return
        invite.mutate({ id: entry.id, send: true }, {
            onSuccess: (result) => {
                onOpenChange(false)
                if (result.sent) return toast.success(`Invite emailed to ${result.email}`)
                toast.error("The email didn't go out", { description: result.problem })
                onProblem({ name: result.name, email: result.email, url: result.url, token: result.token, expiresAt: result.expiresAt, created: result.created })
            },
        })
    }

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!invite.isPending) onOpenChange(next) }}>
            <DialogContent>
                {entry && (
                    <>
                        <DialogHeader>
                            <DialogTitle>Email an invite to {entry.name}?</DialogTitle>
                            <DialogDescription>
                                {entry.status === "waiting"
                                    ? "Their account is created and the account limit goes up by one."
                                    : "A new link is made. Older links for this account stop working."}
                            </DialogDescription>
                        </DialogHeader>
                        <dl className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-lg border bg-muted/40 p-3 text-sm">
                            <dt className="text-muted-foreground">To</dt>
                            <dd className="break-all">{entry.email}</dd>
                            <dt className="text-muted-foreground">From</dt>
                            <dd className="break-all">{connected ? from ?? "Your connected Gmail" : "Gmail isn't connected"}</dd>
                            <dt className="text-muted-foreground">Subject</dt>
                            <dd>You&apos;re invited to Clock Work</dd>
                            <dt className="text-muted-foreground">Link</dt>
                            <dd className="break-all">{origin}/invite…</dd>
                        </dl>
                        {!connected && (
                            <p className="text-sm text-destructive">Close this and connect Gmail at the top of the page first.</p>
                        )}
                        {LOCAL_ORIGIN.test(origin) && (
                            <p className="flex gap-2 text-sm text-amber-700 dark:text-amber-400">
                                <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
                                <span>This link only works on this computer. Set NEXT_PUBLIC_APP_URL to your public address before inviting anyone else.</span>
                            </p>
                        )}
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={invite.isPending}>Cancel</Button>
                            <Button type="button" onClick={send} disabled={!connected || invite.isPending}>
                                {invite.isPending ? <Loader2Icon className="animate-spin" /> : <SendIcon />}
                                Send invite
                            </Button>
                        </DialogFooter>
                    </>
                )}
            </DialogContent>
        </Dialog>
    )
}

function RemoveDialog({ entry, open, onOpenChange }: {
    entry: Entry | null
    open: boolean
    onOpenChange: (open: boolean) => void
}) {
    const remove = useRemoveFromWaitlist()

    const confirm = (event: MouseEvent) => {
        // Keep the dialog open, showing progress, until it is done.
        event.preventDefault()
        if (entry) remove.mutate({ id: entry.id }, { onSuccess: () => onOpenChange(false) })
    }

    return (
        <AlertDialog open={open} onOpenChange={(next) => { if (!remove.isPending) onOpenChange(next) }}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Remove {entry?.name} from the list?</AlertDialogTitle>
                    <AlertDialogDescription>
                        {entry?.status === "waiting"
                            ? "They'd have to join again."
                            : "Only the list entry is removed. Their account stays."}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
                    <AlertDialogAction variant="destructive" onClick={confirm} disabled={remove.isPending}>
                        {remove.isPending ? <><Loader2Icon className="animate-spin" />Removing…</> : "Remove"}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}

function Loading() {
    return (
        <div className="space-y-4">
            <Skeleton className="h-16 w-full max-w-2xl rounded-xl" />
            <Skeleton className="h-8 w-64" />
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

function LoadError() {
    return (
        <div className="flex flex-col items-center rounded-xl border border-destructive/25 bg-destructive/5 px-6 py-14 text-center">
            <AlertTriangleIcon className="size-5 text-destructive" />
            <p className="mt-2 text-sm font-medium">The waiting list couldn&apos;t load</p>
            <p className="mt-1 text-xs text-muted-foreground">Refresh the page to try again.</p>
        </div>
    )
}
