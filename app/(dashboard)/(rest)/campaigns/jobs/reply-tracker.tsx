"use client"

import { useEffect, useEffectEvent, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { ChevronRight, CircleAlert, LoaderCircle, MailSearch, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Switch } from "@/components/ui/switch"
import { FOLLOW_UP_DAYS } from "@/features/campaigns/replies"
import type { ReplyTracker as Tracker } from "@/features/campaigns/server/reply-watch"
import { GMAIL_READ_SCOPE } from "@/features/executions/components/google-sheets/scope"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { connectGoogleInPopup } from "@/features/google/popup"
import { lookForReplies, saveReplySettings } from "./jobs-api"
import { OutcomeChip, ReplyDialog, type SentEmail } from "./reply-dialog"

/** How many of the latest answers show before "Show all". */
const SHORT_LIST = 4

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`

/** What one look at Gmail came to, in a sentence. */
function resultOf({ found = 0, followUps = 0, more, busy }: Awaited<ReturnType<typeof lookForReplies>>, first = false) {
  if (busy) return "A check is running already. Its results show up here."
  const parts = [
    found ? `Found an answer for ${plural(found, "email")}.` : first ? "The reply tracker is on. No answers so far." : "Nothing new.",
    followUps ? `Writing ${plural(followUps, "follow-up")} for you to review.` : "",
    more ? "There is more mail to go through, which goes on in the background." : "",
  ]
  return parts.filter(Boolean).join(" ")
}

/**
 * The reply tracker: turns it on (Google asks for permission to read mail), says how far it has looked, and lists the
 * latest answers. The looking is done on the server, in the background about once an hour.
 */
export function ReplyTracker({ tracker }: { tracker: Tracker }) {
  const router = useRouter()
  const [busy, setBusy] = useState<"connecting" | "saving" | "checking" | null>(null)
  // A check from here that found nothing only moves the time, so the page isn't loaded again for it.
  const [checkedAt, setCheckedAt] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [details, setDetails] = useState<SentEmail | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const looked = useRef(false)

  const { on, ready, recent, followUpDays } = tracker
  // The menu shows what was picked at once, until the page brings what is saved.
  const [days, setDays] = useState(followUpDays)
  const [savedDays, setSavedDays] = useState(followUpDays)
  if (savedDays !== followUpDays) {
    setSavedDays(followUpDays)
    setDays(followUpDays)
  }
  const lastChecked = [tracker.lastCheckedAt, checkedAt].filter((time) => time !== null).sort().at(-1)

  const look = async () => {
    const result = await lookForReplies()
    if (result.found || result.followUps || tracker.error) router.refresh()
    else if (!result.busy) setCheckedAt(new Date().toISOString())
    return result
  }

  // Nobody has looked for a while (the background checks may not be running), so opening the page does, without a word.
  const lookQuietly = useEffectEvent(() => {
    // What went wrong shows in the panel after the refresh.
    look().catch(() => router.refresh())
  })
  useEffect(() => {
    if (!tracker.stale || looked.current) return
    looked.current = true
    lookQuietly()
  }, [tracker.stale])

  /** Runs one action of the panel, and says whether it worked. What goes wrong is shown in a message. */
  const run = async (what: NonNullable<typeof busy>, action: () => Promise<void>) => {
    setBusy(what)
    try {
      await action()
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong.")
      router.refresh()
      return false
    } finally {
      setBusy(null)
    }
  }

  const check = () => run("checking", async () => {
    toast.success(resultOf(await look()))
  })

  /** Asks Google for the permission to read mail. Called right in the click, or the browser blocks the window. */
  const connect = async () => {
    setBusy("connecting")
    const { ok, error } = await connectGoogleInPopup([GMAIL_READ_SCOPE]).catch(() => ({ ok: false, error: "Could not open Google." }))
    setBusy(null)
    if (!ok && error) toast.error("Google was not connected", { description: error.replaceAll("_", " ") })
    return ok
  }

  const reconnect = async () => {
    if (await connect()) await run("checking", async () => {
      toast.success(resultOf(await look()))
      router.refresh()
    })
  }

  const turnOn = async () => {
    looked.current = true
    if (!ready && !await connect()) return
    await run("checking", async () => {
      await saveReplySettings(true, days)
      router.refresh()
      toast.success(resultOf(await look(), true))
    })
  }

  const save = (next: { on: boolean; followUpDays: number }, done: string) => run("saving", async () => {
    await saveReplySettings(next.on, next.followUpDays)
    toast.success(done)
    router.refresh()
  })

  const changeDays = async (next: number) => {
    setDays(next)
    const saved = await save({ on: true, followUpDays: next }, next ? `Follow-ups are drafted after ${next} days without an answer.` : "No follow-ups will be drafted.")
    if (!saved) setDays(followUpDays)
  }

  const problem = !on ? "" : !ready ? "The app may not read this mailbox any more, so answers go unseen." : tracker.error
  const listed = showAll ? recent : recent.slice(0, SHORT_LIST)

  return (
    <section id="answers" aria-label="Reply tracker" className="scroll-mt-4 rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
        <MailSearch className="size-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-sm font-medium">Reply tracker</p>
          <p className="text-xs text-muted-foreground">
            {busy === "checking" ? "Looking through your Gmail…"
              : !on ? "Finds the answers to your job emails in Gmail, marks each job, and drafts a follow-up when nobody answers. You review and send it."
                : (
                  <>
                    {tracker.waiting ? `${plural(tracker.waiting, "email")} waiting for an answer.` : "No email is waiting for an answer."}{" "}
                    {lastChecked && <>{tracker.error ? "Last tried" : "Checked"} <RelativeTime date={lastChecked} />{tracker.email && <span data-pika="private"> in {tracker.email}</span>}.</>}
                  </>
                )}
          </p>
        </div>

        {on ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Draft a follow-up
              <NativeSelect
                size="sm"
                value={days}
                disabled={busy !== null}
                onChange={(event) => void changeDays(Number(event.target.value))}
              >
                {FOLLOW_UP_DAYS.map((option) => <NativeSelectOption key={option} value={option}>after {option} days</NativeSelectOption>)}
                <NativeSelectOption value={0}>never</NativeSelectOption>
              </NativeSelect>
            </label>
            <Button size="sm" variant="outline" data-pika="free" disabled={busy !== null || !ready} onClick={() => void check()}>
              {busy === "checking" ? <LoaderCircle className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}Check now
            </Button>
            <Switch
              checked
              aria-label="Reply tracker"
              title="Turn off"
              disabled={busy !== null}
              onCheckedChange={() => void save({ on: false, followUpDays: days }, "The reply tracker is off. What it found so far stays.")}
            />
          </div>
        ) : (
          // Google's window only opens for a click of the person's own.
          <Button size="sm" data-pika={ready ? undefined : "theirs"} disabled={busy !== null} onClick={() => void turnOn()}>
            {busy && <LoaderCircle className="size-4 animate-spin" />}
            {busy === "connecting" ? "Waiting for Google…" : "Turn on"}
          </Button>
        )}
      </div>

      {!on && !ready && (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">
          Google asks if the app may read your email. It only looks for answers to your job emails, and no AI reads them.
        </p>
      )}

      {problem && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t bg-amber-500/10 px-4 py-2 text-sm text-amber-800 dark:text-amber-300">
          <CircleAlert className="size-4 shrink-0" />
          <p className="min-w-0 flex-1 basis-56">{problem}</p>
          {(!ready || /connect google again/i.test(problem)) && (
            <Button size="sm" variant="outline" className="border-amber-600/40 bg-background/60 text-amber-900 hover:bg-background dark:text-amber-200" disabled={busy !== null} onClick={() => void reconnect()}>
              {busy === "connecting" ? "Waiting for Google…" : "Connect Google again"}
            </Button>
          )}
        </div>
      )}

      {recent.length > 0 && (
        <div className="border-t">
          <ul aria-label="Latest answers" className="divide-y">
            {listed.map((row) => (
              <li key={row.mail.id}>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => { setDetails(row); setDetailsOpen(true) }}
                  className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 text-left text-sm outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 sm:flex-nowrap"
                >
                  <OutcomeChip outcome={row.mail.reply.outcome} className="w-20 text-center" />
                  {/* On a phone the job gets a line of its own, below the outcome and the time. */}
                  <span className="order-last min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-0">
                    <span className="line-clamp-2 font-medium break-words">{row.jobTitle} · {row.company}</span>
                    {row.mail.reply.excerpt && (
                      <span data-pika="private" className="block truncate text-xs text-muted-foreground">{row.mail.reply.excerpt}</span>
                    )}
                  </span>
                  <RelativeTime date={row.mail.reply.at} className="ml-auto shrink-0 text-xs text-muted-foreground" />
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
          {recent.length > SHORT_LIST && (
            <Button variant="ghost" size="sm" className="m-1.5 text-muted-foreground" aria-expanded={showAll} onClick={() => setShowAll((current) => !current)}>
              {showAll ? "Show fewer" : `Show ${recent.length - SHORT_LIST} more`}
            </Button>
          )}
        </div>
      )}

      <ReplyDialog item={details} open={detailsOpen} onOpenChange={setDetailsOpen} />
    </section>
  )
}
