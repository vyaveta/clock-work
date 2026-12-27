"use client"

import { CheckIcon, TriangleAlertIcon, XIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { localDay, shortDay } from "../lib/dates"
import { PASS_SCORE } from "../lib/schedule"
import type { VivaReport } from "../types"
import { Meter } from "./figures"
import { InlineText } from "./markdown"

export const passed = (report: VivaReport) => report.score * 10 >= PASS_SCORE

const LOOK = {
  good: { icon: CheckIcon, className: "text-primary" },
  bad: { icon: XIcon, className: "text-destructive" },
  work: { icon: TriangleAlertIcon, className: "text-chart-3" },
}

function Points({
  title,
  items,
  look,
}: {
  title: string
  items: string[]
  look: keyof typeof LOOK
}) {
  if (!items.length) return null
  const { icon: Icon, className } = LOOK[look]
  return (
    <section className="space-y-1.5">
      <h4 className="text-sm font-medium">{title}</h4>
      <ul className="space-y-1.5">
        {items.map((item, index) => (
          <li key={index} className="flex gap-2 text-sm">
            <Icon
              aria-hidden
              className={`mt-0.5 size-4 shrink-0 ${className}`}
            />
            <span className="min-w-0 break-words">
              <InlineText text={item} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The result of a one-on-one, as an exam paper comes back. */
export function VivaResult({ report }: { report: VivaReport }) {
  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-xl border bg-muted/30 p-4">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="text-3xl font-semibold">
            {report.score}
            <span className="text-base font-normal text-muted-foreground">
              {" "}
              out of 10
            </span>
          </p>
          <Badge variant={passed(report) ? "default" : "secondary"}>
            {passed(report) ? "Passed" : "Not there yet"}
          </Badge>
          <span className="ml-auto text-xs text-muted-foreground">
            {shortDay(localDay(new Date(report.createdAt)))}
          </span>
        </div>
        <Meter value={report.score * 10} label="Your score" />
        <p className="text-sm">
          <InlineText text={report.summary} />
        </p>
      </div>

      <Points
        title="Mistakes you made"
        items={report.mistakes ?? []}
        look="bad"
      />
      <Points title="What to improve" items={report.improvements} look="work" />
      <Points title="What you know well" items={report.strengths} look="good" />
      {report.nextSteps.length > 0 && (
        <section className="space-y-1.5">
          <h4 className="text-sm font-medium">What to do next</h4>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {report.nextSteps.map((item, index) => (
              <li key={index}>
                <InlineText text={item} />
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="space-y-2">
        <h4 className="text-sm font-medium">Question by question</h4>
        {report.answers.map((item, index) => (
          <details key={index} className="rounded-xl border p-3 text-sm">
            <summary className="cursor-pointer">
              <span className="font-medium">{item.score}/10</span> ·{" "}
              <InlineText text={item.question} />
            </summary>
            <div className="mt-2 space-y-2">
              <p className="whitespace-pre-wrap text-muted-foreground">
                {item.answer
                  ? `You said: ${item.answer}`
                  : "You had no answer."}
              </p>
              <p>
                <InlineText text={item.feedback} />
              </p>
              {item.better && (
                <p>
                  <span className="font-medium">A better answer:</span>{" "}
                  <InlineText text={item.better} />
                </p>
              )}
            </div>
          </details>
        ))}
      </section>
    </div>
  )
}

/** Every one-on-one on a topic, newest first, among its notes. */
export function VivaNotes({ reports }: { reports: VivaReport[] }) {
  if (!reports.length) return null
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">Q&amp;A results from Pika</h3>
      {[...reports].reverse().map((report, index) => (
        <details
          key={report.id}
          open={index === 0}
          className="rounded-xl border p-3"
        >
          <summary className="cursor-pointer text-sm">
            <span className="font-medium">{report.score}/10</span>
            {` · ${passed(report) ? "Passed" : "Not there yet"} · ${shortDay(localDay(new Date(report.createdAt)))}`}
          </summary>
          <div className="mt-3">
            <VivaResult report={report} />
          </div>
        </details>
      ))}
    </section>
  )
}
