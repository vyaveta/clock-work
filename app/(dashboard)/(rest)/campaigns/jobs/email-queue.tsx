"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { WhenOpen } from "@/features/sidebar/components/sidebar-context"
import { Check, ChevronDown, CircleAlert, CircleCheck, Clock, LoaderCircle, MailCheck, Send, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import { batchesAdded, currentItemKey, describeQueue, queueProgress, STATE_LABEL, type QueueItem, type QueueSnapshot, type QueueState } from "@/features/campaigns/queue"

// The same colours the table's Stage column uses, so "Draft ready" looks the same in both places.
const CHIP: Record<QueueState, string> = {
  waiting: "bg-muted text-muted-foreground",
  writing: "bg-primary/12 text-primary",
  written: "bg-amber-500/12 text-amber-800 dark:text-amber-300",
  ready: "bg-amber-500/12 text-amber-800 dark:text-amber-300",
  scheduled: "bg-stone-500/10 text-stone-700 dark:text-stone-300",
  sending: "bg-stone-500/10 text-stone-700 dark:text-stone-300",
  sent: "bg-primary/12 text-primary",
  failed: "bg-destructive/10 text-destructive",
}

function StateIcon({ state }: { state: QueueState }) {
  const base = "size-4 shrink-0"
  switch (state) {
    case "writing": return <LoaderCircle aria-hidden className={cn(base, "animate-spin text-primary")} />
    case "written":
    case "ready": return <Check aria-hidden className={cn(base, "text-amber-700 dark:text-amber-300")} />
    case "scheduled": return <Clock aria-hidden className={cn(base, "text-stone-500")} />
    case "sending": return <Send aria-hidden className={cn(base, "text-stone-500")} />
    case "sent": return <CircleCheck aria-hidden className={cn(base, "text-primary")} />
    case "failed": return <CircleAlert aria-hidden className={cn(base, "text-destructive")} />
    default: return <Clock aria-hidden className={cn(base, "text-muted-foreground")} />
  }
}

function QueueRow({ item, current }: { item: QueueItem; current: boolean }) {
  const where = [item.company, item.email].filter(Boolean).join(" · ")
  return (
    <li data-current={current ? "true" : undefined} className="flex items-start gap-3 px-4 py-2.5 text-sm">
      <span className="mt-0.5"><StateIcon state={item.state} /></span>
      <div className="min-w-0 flex-1">
        {item.url ? (
          <a href={item.url} target="_blank" rel="noreferrer" title={item.title} className="block truncate font-medium hover:underline">{item.title}</a>
        ) : (
          <p title={item.title} className="truncate font-medium">{item.title}</p>
        )}
        <p title={where} className="truncate text-xs text-muted-foreground">{where}</p>
        {item.note && (
          <p className={cn("mt-0.5 text-xs", item.state === "failed" ? "text-destructive" : "text-amber-700 dark:text-amber-300")}>{item.note}</p>
        )}
      </div>
      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", CHIP[item.state])}>{STATE_LABEL[item.state]}</span>
    </li>
  )
}

/**
 * The emails the person just queued with Write drafts or Write & send: which jobs they are for, which one is being
 * written now, and how many are done. It reads what the page loaded; the board refreshes the page every few seconds
 * while anything is in progress, so it moves on its own.
 */
export function EmailQueue({ queue }: { queue: QueueSnapshot }) {
  // The list is open while the emails are being written, and closed when the page opens on a finished queueing.
  const [open, setOpen] = useState(queue.live)
  // The queueing the person closed. A new one has another signature, so it shows again.
  const [closed, setClosed] = useState("")
  // Until the person scrolls the list themselves, it keeps the email being written in view.
  const [scrolled, setScrolled] = useState(false)
  const [seen, setSeen] = useState(queue.signature)
  const list = useRef<HTMLUListElement>(null)
  const currentKey = currentItemKey(queue.items)

  // Queueing more opens the list, so the person sees which emails it is for, even if they had hidden it before.
  if (seen !== queue.signature) {
    setSeen(queue.signature)
    if (queue.live && batchesAdded(seen, queue.signature)) {
      setOpen(true)
      setScrolled(false)
    }
  }

  useEffect(() => {
    const element = list.current
    if (!open || !element || scrolled || !currentKey) return
    const row = element.querySelector<HTMLElement>("[data-current]")
    if (!row) return
    // From the row before it, so the email that was just finished is in view above it.
    element.scrollTop = ((row.previousElementSibling as HTMLElement | null) ?? row).offsetTop
  }, [open, scrolled, currentKey])

  if (queue.total === 0 || (!queue.live && closed === queue.signature)) return null

  const { title, detail, tone } = describeQueue(queue)
  const { done, total } = queueProgress(queue)
  const percent = total ? Math.round((done / total) * 100) : 0
  const hidden = queue.total - queue.items.length
  const touched = () => setScrolled(true)

  return (
    <section id="email-queue" aria-label="Email queue" className="scroll-mt-4 rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        {tone === "working" ? (
          queue.writing ? <LoaderCircle aria-hidden className="size-5 shrink-0 animate-spin text-primary" /> : <Send aria-hidden className="size-5 shrink-0 text-primary" />
        ) : tone === "warning" ? (
          <CircleAlert aria-hidden className="size-5 shrink-0 text-amber-600 dark:text-amber-300" />
        ) : (
          <CircleCheck aria-hidden className="size-5 shrink-0 text-primary" />
        )}
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-sm font-medium">{title}</p>
          {detail && <p className="text-xs text-muted-foreground" aria-live="polite">{detail}</p>}
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {queue.counts.ready > 0 && (
            <WhenOpen page="/campaigns/jobs/prepared">
              <Button asChild size="sm" variant="outline">
                <Link href="/campaigns/jobs/prepared"><MailCheck className="size-4" />Review drafts</Link>
              </Button>
            </WhenOpen>
          )}
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={open}
            aria-controls="email-queue-list"
            onClick={() => {
              setOpen((current) => !current)
              setScrolled(false)
            }}
          >
            {open ? "Hide jobs" : "Show jobs"}
            <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
          </Button>
          {!queue.live && (
            <Button size="icon" variant="ghost" className="size-8" aria-label="Close" onClick={() => setClosed(queue.signature)}>
              <X className="size-4" />
            </Button>
          )}
        </div>
      </div>

      {/* The shared Progress draws the bar from `value` but doesn't pass it on to the element, so the number is set here. */}
      <Progress
        value={percent}
        aria-label="Emails done"
        aria-valuenow={percent}
        aria-valuetext={tone === "working" && detail ? detail : title}
        className="mx-4 mb-3 h-1.5 w-auto"
      />

      {open && (
        <>
          <ul
            ref={list}
            id="email-queue-list"
            aria-label="Emails in the queue"
            tabIndex={0}
            onWheel={touched}
            onTouchStart={touched}
            onPointerDown={touched}
            onKeyDown={touched}
            className="relative max-h-72 divide-y overflow-auto border-t"
          >
            {queue.items.map((item) => <QueueRow key={item.key} item={item} current={item.key === currentKey} />)}
          </ul>
          {hidden > 0 && (
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">
              Showing {queue.items.length.toLocaleString("en-US")} of {queue.total.toLocaleString("en-US")}. The numbers above count all of them.
            </p>
          )}
        </>
      )}
    </section>
  )
}
