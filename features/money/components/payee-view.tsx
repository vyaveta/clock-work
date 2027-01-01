"use client"

import {
  ArrowLeftIcon,
  DownloadIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Meter, Stat } from "@/features/learning/components/figures"
import { shortDay } from "@/features/learning/lib/dates"
import { useState } from "react"
import { saveCsv } from "../client/save"
import { useEdit } from "../hooks/use-edit"
import { useMoney } from "../hooks/use-money"
import { formatMoney } from "../lib/amount"
import { monthOf, rateIn } from "../lib/months"
import type { Summary } from "../lib/summary"
import { KINDS } from "../options"
import { MonthGrid } from "./month-grid"
import { standing } from "./payee-card"
import { PayeeIcon } from "./payee-icon"
import { PaymentList } from "./payment-list"
import { SpentChart } from "./spent-chart"
import { TotalChart } from "./total-chart"

/** Everything about one name on the list: where it stands, its chart, and every payment with its proof. */
export function PayeeView({
  summary,
  onBack,
}: {
  summary: Summary
  onBack: () => void
}) {
  const { currency, today } = useMoney()
  const { writePayment, writePayee, dropPayee } = useEdit()
  const [deleting, setDeleting] = useState(false)
  const { payee, payments, paid, left, over, last, owed, overdue, months } =
    summary
  const money = (amount: number) => formatMoney(amount, currency)
  const average = payments.length ? Math.round(paid / payments.length) : 0
  const count = `${payments.length} payment${payments.length === 1 ? "" : "s"}`

  return (
    <div className="space-y-6">
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2 text-muted-foreground"
        onClick={onBack}
      >
        <ArrowLeftIcon />
        All of them
      </Button>
      <header className="flex flex-wrap items-start gap-4">
        <PayeeIcon name={payee.name} kind={payee.kind} className="size-12" />
        <div className="min-w-0 flex-1 basis-56">
          <h1 className="text-2xl font-semibold tracking-tight break-words sm:text-3xl">
            {payee.name}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {standing(summary, currency, today)}
          </p>
          {payee.note && (
            <p className="mt-2 max-w-2xl text-sm whitespace-pre-wrap">
              {payee.note}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <Button onClick={() => writePayment({ draft: { payee: payee.id } })}>
            <PlusIcon />
            Add a payment
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label={`More for ${payee.name}`}
              >
                <MoreHorizontalIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => writePayee({ payee })}>
                <PencilIcon />
                Change
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!payments.length}
                onSelect={() => saveCsv([summary], currency, payee.name, today)}
              >
                <DownloadIcon />
                Save as a spreadsheet
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => setDeleting(true)}
              >
                <Trash2Icon />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <section
        aria-label="In short"
        className="grid grid-cols-2 divide-border overflow-hidden rounded-xl border bg-card sm:grid-cols-4 sm:divide-x max-sm:[&>*:nth-child(n+3)]:border-t"
      >
        <Stat label="Paid so far" value={money(paid)} hint={count} />
        {payee.kind === "total" && (
          <Stat
            label="Still to pay"
            value={money(left)}
            hint={
              over
                ? `${money(over)} more than needed`
                : `of ${money(payee.total ?? 0)}`
            }
          />
        )}
        {payee.kind === "monthly" && (
          <Stat
            label="Open until today"
            value={money(owed)}
            hint={
              overdue.length
                ? `${overdue.length} of ${months.length} months`
                : "Nothing is late"
            }
          />
        )}
        {payee.kind === "open" && (
          <Stat label="Usually" value={money(average)} hint="a payment" />
        )}
        {payee.kind === "monthly" ? (
          <Stat
            label="A month"
            value={money(rateIn(payee, monthOf(today)))}
            hint={payee.dueDay ? `by day ${payee.dueDay}` : "by the end of it"}
          />
        ) : (
          <Stat
            label="First payment"
            value={payments.length ? shortDay(payments.at(-1)!.day) : "–"}
            hint={payments.at(-1)?.day.slice(0, 4)}
          />
        )}
        <Stat
          label="Last payment"
          value={last ? shortDay(last.day) : "–"}
          hint={last ? money(last.amount) : "None yet"}
        />
      </section>

      {payee.kind === "total" && (
        <div className="space-y-1.5">
          <Meter
            value={paid}
            max={payee.total ?? 0}
            label={`${payee.name}: paid so far`}
            className="h-3"
          />
          <p className="text-xs text-muted-foreground">
            {Math.floor(
              Math.min(100, (paid / Math.max(1, payee.total ?? 0)) * 100)
            )}
            % is paid
            {left > 0 &&
              average > 0 &&
              `. At ${money(average)} a time, about ${Math.ceil(left / average)} more payments.`}
          </p>
        </div>
      )}
      {payee.kind === "monthly" && <MonthGrid summary={summary} />}
      {payments.length > 0 &&
        (payee.kind === "total" ? (
          <TotalChart summary={summary} />
        ) : (
          <SpentChart
            payments={payments}
            title={
              payee.kind === "monthly"
                ? "When the money left, by the day you paid"
                : undefined
            }
          />
        ))}

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
          <div>
            <h2 className="text-sm font-medium">Every payment</h2>
            <p className="text-xs text-muted-foreground">
              Press one for its transaction IDs and the proof to send
            </p>
          </div>
          <span className="shrink-0 text-xs text-muted-foreground">
            {count}
          </span>
        </div>
        {payments.length ? (
          <PaymentList summaries={[summary]} />
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">
            Nothing was paid yet. {KINDS[payee.kind].about}.
          </p>
        )}
      </section>

      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {payee.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {payments.length
                ? `Its ${count}, ${money(paid)} in all, go with it. You can undo it right afterwards.`
                : "Nothing was paid for it yet."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                void dropPayee(payee).then((done) => done && onBack())
              }
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
