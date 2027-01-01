"use client"

import { useState } from "react"
import Link from "next/link"
import { parseAsString, useQueryState } from "nuqs"
import {
  CircleAlertIcon,
  DownloadIcon,
  MessageCircleIcon,
  MicIcon,
  MoreHorizontalIcon,
  PlusIcon,
  Settings2Icon,
  UserRoundPlusIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { Stat } from "@/features/learning/components/figures"
import { shortDay } from "@/features/learning/lib/dates"
import { Orb } from "@/features/pika/components/orb"
import { saveCsv } from "../client/save"
import { EditProvider, useEdit } from "../hooks/use-edit"
import { useMoney } from "../hooks/use-money"
import { formatMoney } from "../lib/amount"
import { monthName } from "../lib/months"
import { spentByMonth } from "../lib/summary"
import { CHAT_PAGE } from "../options"
import { PayeeCard } from "./payee-card"
import { PayeeIcon } from "./payee-icon"
import { PayeeView } from "./payee-view"
import { PaymentList } from "./payment-list"
import { SettingsDialog } from "./settings-dialog"
import { SpentChart } from "./spent-chart"

export function MoneyView() {
  return (
    <EditProvider>
      {/* The music button floats over the end of the page. */}
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
        <Pages />
      </div>
    </EditProvider>
  )
}

function Pages() {
  const { all, today } = useMoney()
  const [to, setTo] = useQueryState(
    "to",
    parseAsString.withOptions({ history: "push", scroll: true })
  )
  // The person's own day is only known in the browser.
  if (!today) return <Skeleton className="h-64 w-full rounded-xl" />
  const open = all.find(({ payee }) => payee.id === to)
  return open ? (
    <PayeeView
      key={open.payee.id}
      summary={open}
      onBack={() => void setTo(null)}
    />
  ) : (
    <Everything onOpen={(id) => void setTo(id)} />
  )
}

/** The way to the chat, which is the quickest way to write something down. */
function ChatBanner() {
  return (
    <Link
      href={CHAT_PAGE}
      className="group flex items-center gap-4 rounded-xl border bg-card p-4 transition-colors outline-none hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Orb className="size-11 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">
          Just paid something? Send me the screenshot.
        </span>
        <span className="block text-sm text-muted-foreground">
          Hold the microphone and say “this is for the dentist”. I write down
          the rest.
        </span>
      </span>
      <MicIcon
        aria-hidden
        className="size-5 shrink-0 text-muted-foreground group-hover:text-primary"
      />
    </Link>
  )
}

/** Months that are past their day with something missing. */
function NeedsAttention({ onOpen }: { onOpen: (id: string) => void }) {
  const { all, currency, today } = useMoney()
  const late = all.filter(({ overdue }) => overdue.length)
  if (!late.length) return null
  return (
    <section
      aria-labelledby="attention"
      className="overflow-hidden rounded-xl border border-destructive/40 bg-card"
    >
      <h2
        id="attention"
        className="flex items-center gap-2 border-b border-destructive/20 bg-destructive/5 px-4 py-2.5 text-sm font-medium"
      >
        <CircleAlertIcon aria-hidden className="size-4 text-destructive" />
        Past their day, and not fully paid
      </h2>
      <ul className="divide-y">
        {late.map(({ payee, overdue, owed }) => (
          <li key={payee.id}>
            <button
              type="button"
              onClick={() => onOpen(payee.id)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
            >
              <PayeeIcon
                name={payee.name}
                kind={payee.kind}
                className="size-8 rounded-lg [&_svg]:size-4"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{payee.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {overdue
                    .slice(0, 4)
                    .map(({ month }) => monthName(month, today))
                    .join(", ")}
                  {overdue.length > 4 && ` and ${overdue.length - 4} more`}
                </span>
              </span>
              <span className="shrink-0 font-medium tabular-nums">
                {formatMoney(owed, currency)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Everything({ onOpen }: { onOpen: (id: string) => void }) {
  const { all, money, currency, today } = useMoney()
  const { writePayment, writePayee } = useEdit()
  const [settings, setSettings] = useState(false)
  const say = (amount: number) => formatMoney(amount, currency)
  const spent = spentByMonth(money.payments, today, 2)
  const [before, now] = spent
  const left = all.reduce((sum, one) => sum + one.left, 0)
  const owed = all.reduce((sum, one) => sum + one.owed, 0)
  const last = all
    .flatMap(({ last, payee }) => (last ? [{ ...last, name: payee.name }] : []))
    .sort((a, b) => b.day.localeCompare(a.day))[0]
  const paying = all.filter(({ payee }) => payee.kind === "total")

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Money
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Who you paid, how much and when, with the proof.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {all.length > 0 && (
            <Button onClick={() => writePayment()}>
              <PlusIcon />
              Add a payment
            </Button>
          )}
          <Button asChild variant="outline">
            <Link href={CHAT_PAGE}>
              <MessageCircleIcon />
              Chat
            </Link>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="More">
                <MoreHorizontalIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onSelect={() => writePayee()}>
                <UserRoundPlusIcon />
                Add someone to pay
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!money.payments.length}
                onSelect={() => saveCsv(all, currency, "payments", today)}
              >
                <DownloadIcon />
                Save as a spreadsheet
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setSettings(true)}>
                <Settings2Icon />
                Settings
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {all.length === 0 ? (
        <section className="flex flex-col items-center gap-4 rounded-xl border bg-card px-4 py-12 text-center">
          <Orb className="size-16" />
          <div>
            <h2 className="text-lg font-medium">What do you keep paying?</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
              The dentist you pay off bit by bit, the rent of every month. Add
              it here, or send me a screenshot and I suggest it.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => writePayee({ onSaved: onOpen })}>
              <PlusIcon />
              Add the first one
            </Button>
            <Button asChild variant="outline">
              <Link href={CHAT_PAGE}>
                <MessageCircleIcon />
                Send a screenshot
              </Link>
            </Button>
          </div>
        </section>
      ) : (
        <>
          <section
            aria-label="In short"
            className="grid grid-cols-2 divide-border overflow-hidden rounded-xl border bg-card sm:grid-cols-4 sm:divide-x max-sm:[&>*:nth-child(n+3)]:border-t"
          >
            <Stat
              label="Paid this month"
              value={say(now.amount)}
              hint={`${say(before.amount)} last month`}
            />
            <Stat
              label="Past its day"
              value={say(owed)}
              hint={owed ? "from monthly bills" : "Nothing is late"}
            />
            <Stat
              label="Left to pay off"
              value={say(left)}
              hint={
                paying.length
                  ? paying.map(({ payee }) => payee.name).join(", ")
                  : "No fixed amounts"
              }
            />
            <Stat
              label="Last payment"
              value={last ? say(last.amount) : "–"}
              hint={last ? `${last.name}, ${shortDay(last.day)}` : "None yet"}
            />
          </section>
          <NeedsAttention onOpen={onOpen} />
          <ChatBanner />
          <section aria-labelledby="payees" className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 id="payees" className="text-base font-medium">
                Who you pay
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => writePayee({ onSaved: onOpen })}
              >
                <PlusIcon />
                Add
              </Button>
            </div>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {all.map((summary) => (
                <li key={summary.payee.id}>
                  <PayeeCard
                    summary={summary}
                    onOpen={() => onOpen(summary.payee.id)}
                  />
                </li>
              ))}
            </ul>
          </section>
          {money.payments.length > 0 && (
            <>
              <SpentChart payments={money.payments} />
              <section className="overflow-hidden rounded-xl border bg-card">
                <h2 className="border-b px-4 py-3 text-sm font-medium">
                  Latest payments
                </h2>
                <PaymentList summaries={all} onOpen={onOpen} />
              </section>
            </>
          )}
        </>
      )}
      <SettingsDialog open={settings} onOpenChange={setSettings} />
    </>
  )
}
