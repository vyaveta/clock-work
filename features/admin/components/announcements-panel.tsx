"use client"

import { Suspense, useRef, useState, type FormEvent } from "react"
import { ErrorBoundary } from "react-error-boundary"
import type { inferRouterOutputs } from "@trpc/server"
import { BellRingIcon, Loader2Icon, MegaphoneIcon, SendIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import { ErrorState } from "@/components/error/error-state"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
    AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { NotificationLead } from "@/features/notifications/components/notification-item"
import { ANNOUNCEMENT_BODY_MAX, ANNOUNCEMENT_TITLE_MAX } from "@/features/notifications/lib/constants"
import { cleanLink, MAX_LINK_LENGTH } from "@/features/notifications/lib/link"
import { RelativeTime, useNow } from "@/features/executions/components/history/client-bits"
import type { AppRouter } from "@/trpc/routers/_app"
import { useDeleteAnnouncement, useSendAnnouncement, useSuspenseAnnouncements, useSuspenseAudience } from "../hooks/use-announcements"
import { AdminTabs } from "./admin-tabs"

type Audience = inferRouterOutputs<AppRouter>["announcements"]["audience"]
type Announcement = inferRouterOutputs<AppRouter>["announcements"]["list"][number]
type Problems = Partial<Record<"title" | "body" | "link", string>>

const count = (value: number, word: string) => `${value.toLocaleString("en")} ${word}${value === 1 ? "" : "s"}`
const people = (value: number) => `${value.toLocaleString("en")} ${value === 1 ? "person" : "people"}`

export const AnnouncementsPanel = () => (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <header className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Tell everyone about something new. A message here is added to each person&apos;s Notifications, marked &ldquo;What&apos;s new&rdquo;, and nowhere else:
                nothing pops up when they open Clock Work.
            </p>
        </header>
        <AdminTabs />
        <ErrorBoundary fallback={<ErrorState compact title="What's new couldn't load" />}>
            <Suspense fallback={<Loading />}>
                <Announcements />
            </Suspense>
        </ErrorBoundary>
    </div>
)

function Announcements() {
    const { data: audience } = useSuspenseAudience()
    const { data: sent } = useSuspenseAnnouncements()
    return (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
            <Composer audience={audience} />
            <History items={sent} />
        </div>
    )
}

/* ---------- Writing one ---------- */

function Composer({ audience }: { audience: Audience }) {
    const send = useSendAnnouncement()
    const [title, setTitle] = useState("")
    const [body, setBody] = useState("")
    const [link, setLink] = useState("")
    const [push, setPush] = useState(false)
    const [problems, setProblems] = useState<Problems>({})
    const [confirming, setConfirming] = useState(false)
    const titleRef = useRef<HTMLInputElement>(null)
    const bodyRef = useRef<HTMLTextAreaElement>(null)
    const linkRef = useRef<HTMLInputElement>(null)

    const pushing = push && audience.pushReady
    const clean = cleanLink(link)
    const href = "href" in clean ? clean.href : null

    /** A change to any field clears the messages under the form: they described what was there before. */
    const change = (set: (value: string) => void) => (event: { target: { value: string } }) => {
        set(event.target.value)
        setProblems({})
    }

    /** Checks the form here first, so a mistake shows under its field before anything is asked or sent. */
    const review = (event: FormEvent) => {
        event.preventDefault()
        const found: Problems = {}
        if (!title.trim()) found.title = "Write a title."
        if (!body.trim()) found.body = "Write the message."
        if ("error" in clean) found.link = clean.error
        setProblems(found)
        if (found.title) titleRef.current?.focus()
        else if (found.body) bodyRef.current?.focus()
        else if (found.link) linkRef.current?.focus()
        else setConfirming(true)
    }

    const confirm = () => {
        send.mutate({ title, body, link, push: pushing }, {
            onSuccess: (result) => {
                setConfirming(false)
                setTitle("")
                setBody("")
                setLink("")
                setPush(false)
                toast.success(`Sent to ${people(result.recipients)}`, {
                    description: result.pushRequested && !result.pushSent
                        ? "Push isn't set up on this server, so it went to their notifications only."
                        : result.pushSent ? "The push message is being sent to their devices." : undefined,
                })
            },
            onError: (error) => {
                const field = error.data?.field
                if (field === "title" || field === "body" || field === "link") {
                    setConfirming(false)
                    setProblems({ [field]: error.message })
                }
            },
        })
    }

    return (
        <section className="rounded-xl border bg-card">
            <header className="flex items-center gap-2 border-b px-5 py-4">
                <MegaphoneIcon className="size-4 text-muted-foreground" />
                <h2 className="font-medium">New message</h2>
            </header>
            <form onSubmit={review} noValidate className="space-y-5 px-5 py-5">
                <Field data-invalid={!!problems.title || undefined}>
                    <FieldLabel htmlFor="announcement-title">Title</FieldLabel>
                    <Input
                        id="announcement-title"
                        ref={titleRef}
                        value={title}
                        onChange={change(setTitle)}
                        maxLength={ANNOUNCEMENT_TITLE_MAX}
                        placeholder="Telegram and WhatsApp nodes are here"
                        aria-invalid={!!problems.title}
                    />
                    {problems.title
                        ? <FieldError>{problems.title}</FieldError>
                        : <FieldDescription className="text-right text-xs tabular-nums">{title.length}/{ANNOUNCEMENT_TITLE_MAX}</FieldDescription>}
                </Field>

                <Field data-invalid={!!problems.body || undefined}>
                    <FieldLabel htmlFor="announcement-body">Message</FieldLabel>
                    <Textarea
                        id="announcement-body"
                        ref={bodyRef}
                        value={body}
                        onChange={change(setBody)}
                        maxLength={ANNOUNCEMENT_BODY_MAX}
                        rows={4}
                        placeholder="Send messages from a workflow to Telegram chats and WhatsApp numbers."
                        aria-invalid={!!problems.body}
                        className="resize-none"
                    />
                    {problems.body
                        ? <FieldError>{problems.body}</FieldError>
                        : <FieldDescription className="text-right text-xs tabular-nums">{body.length}/{ANNOUNCEMENT_BODY_MAX}</FieldDescription>}
                </Field>

                <Field data-invalid={!!problems.link || undefined}>
                    <FieldLabel htmlFor="announcement-link">
                        Link <span className="font-normal text-muted-foreground">(optional)</span>
                    </FieldLabel>
                    <Input
                        id="announcement-link"
                        ref={linkRef}
                        value={link}
                        onChange={change(setLink)}
                        maxLength={MAX_LINK_LENGTH}
                        placeholder="/explore, or https://…"
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={!!problems.link}
                    />
                    {problems.link
                        ? <FieldError>{problems.link}</FieldError>
                        : <FieldDescription className="text-xs">Where the message takes people when they open it: a page in Clock Work, or an https:// address.</FieldDescription>}
                </Field>

                <div className="flex items-start justify-between gap-4 rounded-lg border px-3.5 py-3">
                    <div className="min-w-0">
                        <label htmlFor="announcement-push" className="text-sm font-medium">Also send as a push message</label>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                            {audience.pushReady
                                ? `Reaches the ${count(audience.devices, "device")} that allow it, even when Clock Work is closed.`
                                : "Push isn't set up on this server, so this message would only go to notifications."}
                        </p>
                    </div>
                    <Switch id="announcement-push" checked={pushing} onCheckedChange={setPush} disabled={!audience.pushReady} />
                </div>

                <Preview title={title} body={body} href={href} />

                <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-muted-foreground">
                        {audience.people === 0 ? "No one to send it to yet." : `Goes to ${people(audience.people)}.`}
                    </p>
                    <Button type="submit" aria-haspopup="dialog" disabled={send.isPending || audience.people === 0}>
                        <SendIcon />Send
                    </Button>
                </div>
            </form>

            <AlertDialog open={confirming} onOpenChange={(open) => { if (!send.isPending) setConfirming(open) }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Send this to {people(audience.people)}?</AlertDialogTitle>
                        <AlertDialogDescription>
                            It is added to everyone&apos;s Notifications{pushing ? ` and sent as a push message to up to ${count(audience.devices, "device")}` : ""}.
                            You can delete it afterwards to take it out of their lists{pushing ? ", but a push message that has already arrived can't be taken back" : ""}.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={send.isPending}>Not yet</AlertDialogCancel>
                        <AlertDialogAction
                            disabled={send.isPending}
                            // Stays open while sending, so a second press can't send it twice.
                            onClick={(event) => { event.preventDefault(); confirm() }}
                        >
                            {send.isPending ? <Loader2Icon className="animate-spin" /> : <SendIcon />}
                            Send it
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </section>
    )
}

/** How the message will look in someone's list. */
function Preview({ title, body, href }: { title: string; body: string; href: string | null }) {
    return (
        <div className="overflow-hidden rounded-lg border bg-muted/30">
            <p className="border-b px-3.5 py-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">Preview</p>
            <div className="flex gap-3 px-3.5 py-3">
                <NotificationLead type="ANNOUNCEMENT" actor={null} />
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold break-words">{title.trim() || <span className="font-normal text-muted-foreground">Your title</span>}</p>
                    <p className="mt-0.5 line-clamp-3 text-sm break-words whitespace-pre-line text-muted-foreground">{body.trim() || "Your message"}</p>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        just now
                        <Badge variant="secondary">What&apos;s new</Badge>
                        {href && <span className="min-w-0 truncate">Opens {href}</span>}
                    </p>
                </div>
            </div>
        </div>
    )
}

/* ---------- What was sent ---------- */

function History({ items }: { items: Announcement[] }) {
    const remove = useDeleteAnnouncement()
    const [deleting, setDeleting] = useState<Announcement | null>(null)

    return (
        <section className="overflow-hidden rounded-xl border bg-card">
            <header className="border-b px-5 py-4">
                <h2 className="font-medium">Sent so far</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">The latest 50, newest first.</p>
            </header>
            {!items.length ? (
                <div className="flex flex-col items-center px-6 py-14 text-center">
                    <BellRingIcon className="size-6 text-muted-foreground/60" />
                    <p className="mt-3 font-medium">Nothing sent yet</p>
                    <p className="mt-1 max-w-xs text-sm text-muted-foreground">When you send a message it is listed here, with how many people it reached and how many opened it.</p>
                </div>
            ) : (
                <ul className="divide-y">
                    {items.map((item) => (
                        <li key={item.id} className="px-5 py-4">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="font-medium break-words">{item.title}</p>
                                    <p className="mt-0.5 line-clamp-4 text-sm break-words whitespace-pre-line text-muted-foreground">{item.body}</p>
                                    {item.href && <p className="mt-1 truncate text-xs text-muted-foreground">Opens {item.href}</p>}
                                </div>
                                <Button variant="ghost" size="icon-sm" onClick={() => setDeleting(item)} aria-label={`Delete “${item.title}”`} className="shrink-0 text-muted-foreground hover:text-destructive">
                                    <Trash2Icon />
                                </Button>
                            </div>
                            <p className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                                <RelativeTime date={item.createdAt} />
                                {item.sentBy && <span>by {item.sentBy}</span>}
                                <span>Reached {people(item.recipients)}</span>
                                <span>{item.read.toLocaleString("en")} opened it</span>
                                <PushLine item={item} />
                            </p>
                        </li>
                    ))}
                </ul>
            )}

            <AlertDialog open={deleting !== null} onOpenChange={(open) => { if (!open && !remove.isPending) setDeleting(null) }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete “{deleting?.title}”?</AlertDialogTitle>
                        <AlertDialogDescription>
                            It disappears from the notifications of everyone it was sent to.
                            {deleting?.push ? " A push message that already arrived on someone's device can't be taken back." : ""}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={remove.isPending}>Keep it</AlertDialogCancel>
                        <AlertDialogAction
                            variant="destructive"
                            disabled={remove.isPending}
                            onClick={(event) => {
                                event.preventDefault()
                                if (deleting) remove.mutate({ id: deleting.id }, { onSettled: () => setDeleting(null) })
                            }}
                        >
                            {remove.isPending ? <Loader2Icon className="animate-spin" /> : <Trash2Icon />}
                            Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </section>
    )
}

/** How long after sending the push count can still be catching up: the devices are sent to after the announcement is saved. */
const PUSH_SETTLE_MS = 10 * 60_000

/** How many devices the push reached. A message sent a moment ago says it is still going out rather than "0 devices". */
function PushLine({ item }: { item: Announcement }) {
    const now = useNow(30_000)
    if (!item.push) return <span>No push</span>
    const going = item.pushed === 0 && now !== null && now - new Date(item.createdAt).getTime() < PUSH_SETTLE_MS
    return <span>{going ? "Push is being sent…" : `Push to ${count(item.pushed, "device")}`}</span>
}

/* ---------- Loading and errors ---------- */

function Loading() {
    return (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]" aria-busy="true" aria-label="Loading">
            <div className="space-y-4 rounded-xl border bg-card p-5">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-24" />
            </div>
            <div className="divide-y rounded-xl border bg-card">
                {[0, 1, 2].map((row) => (
                    <div key={row} className="space-y-2 px-5 py-4"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-3/4" /></div>
                ))}
            </div>
        </div>
    )
}
