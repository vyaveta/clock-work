"use client"

import { useEffect, useState, type FormEvent } from "react"
import { CheckIcon, CopyIcon, FlagIcon, Loader2Icon, SendIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { buildErrorReport, MAX_NOTE } from "@/features/feedback/error-report"
import { sendFeedback, SendFeedbackError } from "@/features/feedback/send"
import type { ErrorInfo } from "@/lib/error-info"

/** Where and when the button was pressed, read in the browser at that moment. */
type Moment = { address: string; browser: string; at: Date }

type Progress =
    | { step: "writing" }
    | { step: "sending" }
    | { step: "sent" }
    | { step: "failed"; message: string; signIn: boolean }

/** Says why a report could not be sent, in words for the person. */
function explain(error: unknown): { message: string; signIn: boolean } {
    if (error instanceof SendFeedbackError) {
        return error.status === 401
            ? { message: "You need to be signed in to send a report.", signIn: true }
            : { message: error.message, signIn: false }
    }
    // The request never got an answer: the connection is down.
    return { message: "The report couldn't be sent. Check your connection and try again.", signIn: false }
}

/**
 * "Report this problem" on an error screen: a button that opens a short form. It sends an ordinary bug report to
 * the admins (the same one as Feedback → Bug, so they read it and the person follows it there), with the page, the
 * time and what is known about the error already written in. The person only adds what they were doing, and sees
 * exactly what will be sent.
 *
 * Needs no providers (a plain `fetch`), so it also works on the screen that replaces the whole app. Give it a `key`
 * that changes with the error, so a second error is not shown as already reported.
 */
export function ReportProblem({ screen, info }: { screen: string; info: ErrorInfo }) {
    const [open, setOpen] = useState(false)
    const [moment, setMoment] = useState<Moment | null>(null)
    const [note, setNote] = useState("")
    const [progress, setProgress] = useState<Progress>({ step: "writing" })
    const [copied, setCopied] = useState<"no" | "yes" | "failed">("no")

    const sending = progress.step === "sending"
    const sent = progress.step === "sent"
    const report = moment ? buildErrorReport({ screen, info, address: moment.address, note, now: moment.at, browser: moment.browser }) : null

    const changeOpen = (next: boolean) => {
        // The request is on its way: closing now would hide whether it worked.
        if (sending) return
        setOpen(next)
        if (!next) return
        setMoment({ address: window.location.href, browser: navigator.userAgent, at: new Date() })
        setCopied("no")
        if (progress.step === "failed") setProgress({ step: "writing" })
    }

    const submit = async (event: FormEvent) => {
        event.preventDefault()
        if (!report || sending) return
        setProgress({ step: "sending" })
        const form = new FormData()
        form.set("kind", report.kind)
        form.set("title", report.title)
        form.set("details", report.details)
        form.set("page", report.page)
        try {
            await sendFeedback(form)
            setProgress({ step: "sent" })
        } catch (error) {
            setProgress({ step: "failed", ...explain(error) })
        }
    }

    const copy = async () => {
        if (!report) return
        try {
            await navigator.clipboard.writeText(`${report.title}\n\n${report.details}`)
            setCopied("yes")
        } catch {
            setCopied("failed")
        }
    }
    useEffect(() => {
        if (copied !== "yes") return
        const timer = setTimeout(() => setCopied("no"), 2000)
        return () => clearTimeout(timer)
    }, [copied])

    return (
        <>
            <Button variant="outline" size="sm" aria-haspopup="dialog" onClick={() => changeOpen(true)} disabled={sent}>
                {sent ? <CheckIcon /> : <FlagIcon />}
                {sent ? "Reported" : "Report this problem"}
            </Button>

            <Dialog open={open} onOpenChange={changeOpen}>
                <DialogContent className="sm:max-w-md">
                    {sent ? (
                        <div className="grid gap-4">
                            <DialogHeader className="items-center text-center">
                                <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                                    <CheckIcon className="size-5" />
                                </span>
                                <DialogTitle>Thanks, it was sent</DialogTitle>
                                <DialogDescription>The admins can see it now. You can follow what happens to it under Feedback.</DialogDescription>
                            </DialogHeader>
                            <DialogFooter>
                                <Button variant="outline" asChild><a href="/feedback">Open Feedback</a></Button>
                                <Button onClick={() => changeOpen(false)}>Close</Button>
                            </DialogFooter>
                        </div>
                    ) : (
                        <form onSubmit={submit} noValidate className="grid gap-4">
                            <DialogHeader>
                                <DialogTitle>Report this problem</DialogTitle>
                                <DialogDescription>
                                    This goes to the admins, who will look into it. The page and what went wrong are included. Tell us what you were doing if you can.
                                </DialogDescription>
                            </DialogHeader>

                            <Field>
                                <FieldLabel htmlFor="error-report-note">
                                    What were you doing? <span className="font-normal text-muted-foreground">(optional)</span>
                                </FieldLabel>
                                <Textarea
                                    id="error-report-note"
                                    value={note}
                                    onChange={(event) => setNote(event.target.value)}
                                    maxLength={MAX_NOTE}
                                    placeholder="For example: I opened a profile from Explore and this appeared."
                                    className="min-h-24"
                                    disabled={sending}
                                />
                            </Field>

                            <details className="rounded-lg border bg-muted/30 text-xs">
                                <summary className="cursor-pointer px-3 py-2 font-medium text-muted-foreground select-none hover:text-foreground">What gets sent</summary>
                                <div className="space-y-2 border-t px-3 py-2">
                                    <pre className="max-h-40 overflow-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap wrap-anywhere">
                                        {report ? `${report.title}\n\n${report.details}` : ""}
                                    </pre>
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="text-muted-foreground">Admins see this with your name and email.</p>
                                        <Button type="button" variant="ghost" size="xs" onClick={copy}>
                                            {copied === "yes" ? <CheckIcon /> : <CopyIcon />}
                                            {copied === "yes" ? "Copied" : "Copy"}
                                        </Button>
                                    </div>
                                    {copied === "failed" && <p className="text-destructive">Copying didn&apos;t work. Select the text above and copy it yourself.</p>}
                                </div>
                            </details>

                            {progress.step === "failed" && (
                                <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                                    {progress.message}{" "}
                                    {progress.signIn && <a href="/signin" className="font-medium underline underline-offset-3">Sign in</a>}
                                </p>
                            )}

                            <DialogFooter>
                                <Button type="button" variant="outline" onClick={() => changeOpen(false)} disabled={sending}>Cancel</Button>
                                <Button type="submit" disabled={sending}>
                                    {sending ? <Loader2Icon className="animate-spin" /> : <SendIcon />}
                                    {sending ? "Sending…" : "Send report"}
                                </Button>
                            </DialogFooter>
                        </form>
                    )}
                </DialogContent>
            </Dialog>
        </>
    )
}
