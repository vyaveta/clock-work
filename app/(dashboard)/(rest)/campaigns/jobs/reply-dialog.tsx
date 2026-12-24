"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowUpRight, LoaderCircle, MailPlus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { isAnswered, OUTCOME_LABEL, type OutcomeChoice, type ReplyOutcome } from "@/features/campaigns/replies"
import type { JobMail } from "@/features/campaigns/types"
import { saveOutcome, writeFollowUp } from "./jobs-api"

export const OUTCOME_CLASS: Record<ReplyOutcome, string> = {
  interview: "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300",
  replied: "bg-sky-500/12 text-sky-800 dark:text-sky-300",
  rejected: "bg-stone-500/10 text-stone-700 dark:text-stone-300",
  bounced: "bg-orange-500/12 text-orange-800 dark:text-orange-300",
  auto: "bg-muted text-muted-foreground",
}

export function OutcomeChip({ outcome, className }: { outcome: ReplyOutcome; className?: string }) {
  return (
    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", OUTCOME_CLASS[outcome], className)}>
      {OUTCOME_LABEL[outcome]}
    </span>
  )
}

/** An email that was sent, and the job it was for. */
export type SentEmail = { jobTitle: string; company: string; mail: JobMail }

const CHOICES: { value: OutcomeChoice; label: string }[] = [
  { value: "none", label: "No answer yet" },
  { value: "replied", label: OUTCOME_LABEL.replied },
  { value: "interview", label: OUTCOME_LABEL.interview },
  { value: "rejected", label: OUTCOME_LABEL.rejected },
]

// In the person's own time zone: this is only drawn after a click, never on the server.
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" })
const moment = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })

/** What else there is to know about an answer, below its first words. */
function notesOn(reply: NonNullable<JobMail["reply"]>) {
  const bounced = reply.outcome === "bounced"
  return [
    reply.outcome === "auto" ? "Only a machine answered so far, so the app keeps looking." : "",
    reply.spam ? "Gmail had put this in Spam." : "",
    reply.blocked && bounced ? "The address is on your Never email list now, so nothing else goes to it." : "",
    reply.blocked && !bounced ? "They asked not to be contacted, so the address is on your Never email list now." : "",
    bounced ? "If the job lists another address, tick the job and press Write drafts. It goes to the next one." : "",
  ].filter(Boolean)
}

/** What came back for one email: the answer, what it means, and a follow-up when there is none. */
export function ReplyDialog({ item, open, onOpenChange }: { item: SentEmail | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter()
  const [busy, setBusy] = useState<OutcomeChoice | "follow-up" | null>(null)
  if (!item) return null
  const { jobTitle, company, mail } = item
  const { reply, followUp } = mail
  const answered = isAnswered(reply)
  const current = !reply || !answered ? "none" : reply.outcome

  /** Runs one change, says what it did, and closes: the list behind shows the result. */
  const run = async (what: NonNullable<typeof busy>, change: () => Promise<unknown>, done: string, detail?: string) => {
    setBusy(what)
    try {
      await change()
      toast.success(done, detail ? { description: detail } : undefined)
      onOpenChange(false)
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong.")
    } finally {
      setBusy(null)
    }
  }
  const choose = (choice: (typeof CHOICES)[number]) =>
    run(choice.value, () => saveOutcome(mail.id, choice.value), choice.value === "none" ? "Waiting for an answer again." : `Marked as ${choice.label}.`)
  const followUpNow = () =>
    run("follow-up", () => writeFollowUp(mail.id), "Writing a follow-up.", "It will wait on Review drafts. Nothing is sent until you press Send.")

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-lg"
        // The first button changes the outcome, so the keyboard starts on the dialog itself.
        onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus() }}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 break-words">{jobTitle}</DialogTitle>
          <DialogDescription className="break-words" data-pika="private">
            {company} · sent to {mail.to} on {day.format(new Date(mail.sentAt))}
          </DialogDescription>
        </DialogHeader>

        {reply ? (
          <div className="space-y-2.5 rounded-xl border bg-muted/30 p-3.5" data-pika="private">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <OutcomeChip outcome={reply.outcome} />
              {reply.from && <span className="min-w-0 font-medium break-words">{reply.from}</span>}
              <span className="ml-auto text-xs text-muted-foreground">{moment.format(new Date(reply.at))}</span>
            </div>
            {reply.excerpt
              ? <p className="text-sm leading-6 break-words whitespace-pre-wrap">{reply.excerpt}</p>
              : reply.by === "you" && <p className="text-sm text-muted-foreground">You noted this yourself.</p>}
            {notesOn(reply).map((note) => <p key={note} className="text-xs text-muted-foreground">{note}</p>)}
            {reply.link && (
              <Button asChild size="sm" variant="outline">
                <a href={reply.link} target="_blank" rel="noreferrer">Open in Gmail<ArrowUpRight className="size-3.5" /></a>
              </Button>
            )}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed px-3.5 py-3 text-sm text-muted-foreground">No answer yet.</p>
        )}

        <div className="space-y-2">
          <p id="reply-outcome" className="text-sm font-medium">What happened?</p>
          {/* Each of these saves at once, unlike the choices in a form. */}
          <div role="group" aria-labelledby="reply-outcome" data-pika="ask" className="flex flex-wrap gap-1.5">
            {CHOICES.map((choice) => (
              <Button
                key={choice.value}
                size="sm"
                variant={current === choice.value ? "default" : "outline"}
                aria-pressed={current === choice.value}
                disabled={busy !== null}
                // Choosing what is there already would only turn the app's reading into the person's.
                onClick={() => current !== choice.value && void choose(choice)}
              >
                {busy === choice.value && <LoaderCircle className="size-3.5 animate-spin" />}
                {choice.label}
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            The app reads answers by simple rules and can get one wrong. What you choose here stays.
          </p>
        </div>

        {(!answered || followUp?.state === "sent") && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-4 text-sm">
            <div className="min-w-0 flex-1 basis-52">
              <p className="font-medium">Follow-up</p>
              <p className="text-xs break-words text-muted-foreground">
                {!followUp ? "A short second email in the same conversation. It waits for you on Review drafts."
                  : followUp.state === "writing" ? "It is being written."
                    : followUp.state === "ready" ? "It is written and waits for you."
                      : followUp.state === "sending" ? "It is waiting for its turn to go out."
                        : followUp.state === "sent" ? `Sent on ${day.format(new Date(followUp.at))}.`
                          : `It could not be written. ${followUp.error}`}
              </p>
            </div>
            {followUp?.state === "ready" ? (
              <Button asChild size="sm" variant="outline"><Link href="/campaigns/jobs/prepared">Review drafts</Link></Button>
            ) : (!followUp || followUp.state === "failed") && (
              <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void followUpNow()}>
                {busy === "follow-up" ? <LoaderCircle className="size-4 animate-spin" /> : <MailPlus className="size-4" />}
                {followUp ? "Try again" : "Write one now"}
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
