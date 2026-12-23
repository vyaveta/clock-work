"use client"

import { Suspense, useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react"
import { ErrorBoundary } from "react-error-boundary"
import { ImagePlusIcon, Loader2Icon, SendIcon, XIcon } from "lucide-react"
import { toast } from "sonner"
import { ErrorState } from "@/components/error/error-state"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { FeedbackKind } from "@/lib/generated/prisma/enums"
import { cn } from "@/lib/utils"
import { useSendFeedback, useSuspenseMyFeedback } from "../hooks/use-feedback"
import { MAX_DETAILS, MAX_PAGE, MAX_SCREENSHOTS, MAX_TITLE } from "../limits"
import { prepareScreenshot } from "./prepare-screenshot"
import { Details, KindBadge, KINDS, Screenshots, StatusBadge } from "./report-parts"

const PROMPTS = {
    [FeedbackKind.BUG]: {
        title: "What went wrong, in a few words",
        details: "What did you do, what happened, and what did you expect instead?",
        page: "Where did it happen?",
        send: "Send bug report",
    },
    [FeedbackKind.SUGGESTION]: {
        title: "Your idea, in a few words",
        details: "What would you like, and what would it help you do?",
        page: "Which part of the app is it about?",
        send: "Send suggestion",
    },
}

export const FeedbackView = () => (
    <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-6 sm:px-6 lg:py-8">
        <div className="space-y-6">
            <header>
                <h1 className="text-2xl font-semibold tracking-tight">Feedback</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Report a bug or suggest an improvement. Admins read these, and you can follow their status here.
                </p>
            </header>
            <ReportForm />
        </div>
        <section className="space-y-3">
            <h2 className="font-medium">Your reports</h2>
            <ErrorBoundary fallback={<ErrorState compact title="Your reports couldn't load" />}>
                <Suspense fallback={<Skeleton className="h-28 w-full rounded-xl" />}>
                    <MyReports />
                </Suspense>
            </ErrorBoundary>
        </section>
    </div>
)

/* ---------- Screenshots to send ---------- */

type Shot = { file: File; url: string }

function useScreenshots() {
    const [shots, setShots] = useState<Shot[]>([])
    const [preparing, setPreparing] = useState(0)
    const latest = useRef(shots)
    useEffect(() => { latest.current = shots }, [shots])
    // Frees the previews when the page is left.
    useEffect(() => () => latest.current.forEach((shot) => URL.revokeObjectURL(shot.url)), [])

    const add = useCallback(async (files: File[]) => {
        const pictures = files.filter((file) => file.type.startsWith("image/"))
        if (pictures.length < files.length) toast.error("Only pictures can be attached")
        const room = Math.max(0, MAX_SCREENSHOTS - latest.current.length)
        if (pictures.length > room) toast.error(`You can attach up to ${MAX_SCREENSHOTS} screenshots`)
        for (const picture of pictures.slice(0, room)) {
            setPreparing((count) => count + 1)
            try {
                const file = await prepareScreenshot(picture)
                const shot = { file, url: URL.createObjectURL(file) }
                setShots((current) => current.length < MAX_SCREENSHOTS ? [...current, shot] : current)
            } catch (error) {
                toast.error("Could not attach it", { description: error instanceof Error ? error.message : undefined })
            } finally {
                setPreparing((count) => count - 1)
            }
        }
    }, [])

    const remove = (url: string) => {
        URL.revokeObjectURL(url)
        setShots((current) => current.filter((shot) => shot.url !== url))
    }
    const clear = () => {
        latest.current.forEach((shot) => URL.revokeObjectURL(shot.url))
        setShots([])
    }

    // A screenshot on the clipboard can be pasted anywhere on the page.
    useEffect(() => {
        const paste = (event: ClipboardEvent) => {
            // Text stays text, even when the clipboard also holds a picture of it, as from a spreadsheet.
            if (!event.clipboardData || event.clipboardData.types.includes("text/plain")) return
            const files = [...event.clipboardData.files].filter((file) => file.type.startsWith("image/"))
            if (!files.length) return
            event.preventDefault()
            void add(files)
        }
        document.addEventListener("paste", paste)
        return () => document.removeEventListener("paste", paste)
    }, [add])

    return { shots, preparing: preparing > 0, add, remove, clear }
}

/* ---------- The form ---------- */

function ReportForm() {
    const send = useSendFeedback()
    const { shots, preparing, add, remove, clear } = useScreenshots()
    const [kind, setKind] = useState<FeedbackKind>(FeedbackKind.BUG)
    const [title, setTitle] = useState("")
    const [details, setDetails] = useState("")
    const [page, setPage] = useState("")
    const [errors, setErrors] = useState<{ title?: string; details?: string }>({})
    const [dragging, setDragging] = useState(false)
    const picker = useRef<HTMLInputElement>(null)
    const prompts = PROMPTS[kind]

    const submit = (event: FormEvent) => {
        event.preventDefault()
        const next = {
            title: title.trim() ? undefined : "Add a title.",
            details: details.trim() ? undefined : "Add some details.",
        }
        setErrors(next)
        if (next.title || next.details || preparing || send.isPending) return

        const form = new FormData()
        form.set("kind", kind)
        form.set("title", title)
        form.set("details", details)
        if (page.trim()) form.set("page", page)
        shots.forEach((shot) => form.append("screenshots", shot.file))
        send.mutate(form, {
            onSuccess: () => {
                setTitle("")
                setDetails("")
                setPage("")
                clear()
            },
        })
    }

    const dragOver = (event: DragEvent) => {
        if (!event.dataTransfer.types.includes("Files")) return
        event.preventDefault()
        setDragging(true)
    }
    const drop = (event: DragEvent) => {
        if (!event.dataTransfer.files.length) return
        event.preventDefault()
        setDragging(false)
        void add([...event.dataTransfer.files])
    }

    return (
        <form
            onSubmit={submit}
            onDragOver={dragOver}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
            onDrop={drop}
            noValidate
            className={cn("rounded-xl border bg-card p-5 transition-colors", dragging && "border-primary bg-primary/5")}
        >
            <fieldset disabled={send.isPending} className="min-w-0 space-y-4">
                <ToggleGroup
                    type="single"
                    variant="outline"
                    value={kind}
                    // Pressing the chosen one again would leave neither chosen.
                    onValueChange={(value) => { if (value) setKind(value as FeedbackKind) }}
                    aria-label="What are you sending?"
                >
                    {Object.values(FeedbackKind).map((value) => {
                        const { label, icon: Icon } = KINDS[value]
                        return <ToggleGroupItem key={value} value={value} className="px-3"><Icon />{label}</ToggleGroupItem>
                    })}
                </ToggleGroup>

                <Field data-invalid={!!errors.title || undefined}>
                    <FieldLabel htmlFor="feedback-title">Title</FieldLabel>
                    <Input
                        id="feedback-title"
                        value={title}
                        onChange={(event) => { setTitle(event.target.value); setErrors((current) => ({ ...current, title: undefined })) }}
                        maxLength={MAX_TITLE}
                        placeholder={prompts.title}
                        aria-invalid={!!errors.title}
                        autoComplete="off"
                    />
                    {errors.title && <FieldError>{errors.title}</FieldError>}
                </Field>

                <Field data-invalid={!!errors.details || undefined}>
                    <FieldLabel htmlFor="feedback-details">Details</FieldLabel>
                    <Textarea
                        id="feedback-details"
                        value={details}
                        onChange={(event) => { setDetails(event.target.value); setErrors((current) => ({ ...current, details: undefined })) }}
                        maxLength={MAX_DETAILS}
                        placeholder={prompts.details}
                        aria-invalid={!!errors.details}
                        className="min-h-32"
                    />
                    {errors.details && <FieldError>{errors.details}</FieldError>}
                </Field>

                <Field>
                    <FieldLabel htmlFor="feedback-page">{prompts.page} <span className="font-normal text-muted-foreground">(optional)</span></FieldLabel>
                    <Input
                        id="feedback-page"
                        value={page}
                        onChange={(event) => setPage(event.target.value)}
                        maxLength={MAX_PAGE}
                        placeholder="For example: the workflow editor"
                        autoComplete="off"
                    />
                </Field>

                <div className="space-y-2">
                    <p className="text-sm font-medium">Screenshots <span className="font-normal text-muted-foreground">(optional, up to {MAX_SCREENSHOTS})</span></p>
                    <ul className="flex flex-wrap gap-2">
                        {shots.map((shot, index) => (
                            <li key={shot.url} className="relative">
                                {/* eslint-disable-next-line @next/next/no-img-element -- a preview of a file that is only in the browser */}
                                <img src={shot.url} alt={`Screenshot ${index + 1}`} className="h-20 w-32 rounded-lg border bg-muted object-cover object-top" />
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="icon-xs"
                                    onClick={() => remove(shot.url)}
                                    aria-label={`Remove screenshot ${index + 1}`}
                                    className="absolute -top-2 -right-2 rounded-full border shadow-sm"
                                >
                                    <XIcon />
                                </Button>
                            </li>
                        ))}
                        {shots.length < MAX_SCREENSHOTS && (
                            <li>
                                <button
                                    type="button"
                                    data-pika="theirs"
                                    onClick={() => picker.current?.click()}
                                    className="flex h-20 w-32 flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-xs text-muted-foreground outline-none hover:bg-muted/60 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                                >
                                    {preparing ? <Loader2Icon className="size-4 animate-spin" /> : <ImagePlusIcon className="size-4" />}
                                    {preparing ? "Adding…" : "Add picture"}
                                </button>
                            </li>
                        )}
                    </ul>
                    <input
                        ref={picker}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        multiple
                        hidden
                        onChange={(event) => {
                            void add([...(event.target.files ?? [])])
                            // So the same file can be chosen again after removing it.
                            event.target.value = ""
                        }}
                    />
                    <p className="text-xs text-muted-foreground">
                        Choose a picture, paste one, or drop it on this form. Admins will see it, so hide any passwords or keys first.
                    </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                    <p className="text-xs text-muted-foreground">Admins see what you send, with your name and email.</p>
                    <Button type="submit" disabled={send.isPending || preparing}>
                        {send.isPending ? <Loader2Icon className="size-4 animate-spin" /> : <SendIcon className="size-4" />}
                        {prompts.send}
                    </Button>
                </div>
            </fieldset>
        </form>
    )
}

/* ---------- What you've sent ---------- */

function MyReports() {
    const { data } = useSuspenseMyFeedback()
    if (!data.length) {
        return <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">Nothing sent yet.</p>
    }
    return (
        <ul className="space-y-3">
            {data.map((report) => (
                <li key={report.id} className="space-y-2 rounded-xl border bg-card p-4">
                    <div className="flex flex-wrap items-center gap-2">
                        <KindBadge kind={report.kind} />
                        <h3 className="min-w-0 flex-1 basis-40 font-medium wrap-anywhere">{report.title}</h3>
                        <StatusBadge status={report.status} />
                    </div>
                    <p className="text-xs wrap-anywhere text-muted-foreground">
                        <RelativeTime date={report.createdAt} />
                        {report.page && <> · {report.page}</>}
                    </p>
                    <Details text={report.details} />
                    <Screenshots screenshots={report.screenshots} />
                </li>
            ))}
        </ul>
    )
}
