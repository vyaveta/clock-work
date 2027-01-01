"use client"

import { useState } from "react"
import {
  BotIcon,
  ChevronDownIcon,
  ImageIcon,
  MoreHorizontalIcon,
  PencilIcon,
  Trash2Icon,
  WebhookIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { shortDay } from "@/features/learning/lib/dates"
import { cn } from "@/lib/utils"
import { fileAt } from "../client/api"
import { useEdit } from "../hooks/use-edit"
import { useMoney } from "../hooks/use-money"
import { formatMoney } from "../lib/amount"
import { monthName } from "../lib/months"
import {
  clockTime,
  monthsOfPayments,
  proofOf,
  type Summary,
} from "../lib/summary"
import type { Payment } from "../types"
import { CopyButton } from "./copy-button"
import { Picture } from "./picture"

/** Shown at first, and added with each press. */
const PAGE = 20

/** An ID with a button that copies it. */
function Reference({ name, value }: { name: string; value: string }) {
  return (
    <div className="flex min-w-0 items-center gap-1">
      <dt className="shrink-0 text-muted-foreground">{name}</dt>
      <dd className="min-w-0 truncate font-mono" title={value}>
        {value}
      </dd>
      <CopyButton text={value} label={`the ${name}`} className="shrink-0" />
    </div>
  )
}

function PaymentRow({
  payment,
  summary,
  months,
  named,
  onOpen,
}: {
  payment: Payment
  summary: Summary
  /** The months it paid for. */
  months: string[]
  /** With who it was for, in a list of different ones. */
  named: boolean
  onOpen?: (payee: string) => void
}) {
  const { currency, today } = useMoney()
  const { writePayment, dropPayment } = useEdit()
  const [open, setOpen] = useState(false)
  const { payee } = summary
  const { amount, day, time, method, txn, google, paidTo, note } = payment
  const forMonths = months.map((month) => monthName(month, today)).join(", ")
  const paidFor = forMonths && `For ${forMonths}`
  const name = named ? payee.name : paidFor || paidTo || method || payee.name
  // What it was for comes first: on a phone, the rest may not fit.
  const about = [paidFor, method, note]
    .filter((part) => part && part !== name)
    .join(" · ")
  const title = `${formatMoney(amount, currency)} on ${shortDay(day)}`
  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span className="w-16 shrink-0 text-sm">
            <span className="block">{shortDay(day)}</span>
            {time && (
              <span className="block text-xs text-muted-foreground">
                {clockTime(time)}
              </span>
            )}
          </span>
          <span className="min-w-0 flex-1 text-sm">
            <span className="block truncate font-medium">{name}</span>
            {about && (
              <span className="block truncate text-xs text-muted-foreground">
                {about}
              </span>
            )}
          </span>
          {payment.file && (
            <ImageIcon
              aria-label="With a screenshot"
              className="size-3.5 shrink-0 text-muted-foreground"
            />
          )}
          <span className="shrink-0 text-sm font-medium tabular-nums">
            {formatMoney(amount, currency)}
          </span>
          <ChevronDownIcon
            aria-hidden
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180"
            )}
          />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`More for ${title}`}
            >
              <MoreHorizontalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => writePayment({ payment })}>
              <PencilIcon />
              Change
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => void dropPayment(payment)}
            >
              <Trash2Icon />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {open && (
        <div className="mt-3 flex gap-4 rounded-lg bg-muted/50 p-3">
          {payment.file && (
            <Picture src={fileAt(payment.file)}>
              <button
                type="button"
                aria-label="Open the screenshot"
                className="shrink-0 self-start overflow-hidden rounded-md border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={fileAt(payment.file)}
                  alt=""
                  loading="lazy"
                  className="h-28 w-16 object-cover object-top"
                />
              </button>
            </Picture>
          )}
          <div className="min-w-0 flex-1 space-y-2 text-xs">
            <dl className="space-y-1">
              {paidTo && (
                <div className="flex gap-1">
                  <dt className="text-muted-foreground">Paid to</dt>
                  <dd className="min-w-0 break-words">{paidTo}</dd>
                </div>
              )}
              {txn && <Reference name="UPI transaction ID" value={txn} />}
              {google && (
                <Reference name="Google transaction ID" value={google} />
              )}
              {note && (
                <div className="flex gap-1">
                  <dt className="text-muted-foreground">Note</dt>
                  <dd className="min-w-0 break-words">{note}</dd>
                </div>
              )}
              {!txn && !google && (
                <p className="text-muted-foreground">
                  No transaction ID is saved for this one.
                </p>
              )}
            </dl>
            {payment.source !== "you" && (
              <p className="flex items-center gap-1 text-muted-foreground">
                {payment.source === "pika" ? (
                  <BotIcon aria-hidden className="size-3.5" />
                ) : (
                  <WebhookIcon aria-hidden className="size-3.5" />
                )}
                {payment.source === "pika"
                  ? "Written down by Pika"
                  : `Sent by ${payment.app || "another app"}`}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <CopyButton
                variant="outline"
                text={proofOf(payee, payment, currency, months)}
                label="everything about this payment"
              >
                Copy the proof
              </CopyButton>
              {onOpen && (
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => onOpen(payee.id)}
                >
                  All for {payee.name}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </li>
  )
}

/** Payments, the newest first. Each opens to its IDs, its screenshot and the proof. */
export function PaymentList({
  summaries,
  onOpen,
}: {
  /** One, or everyone. */
  summaries: Summary[]
  onOpen?: (payee: string) => void
}) {
  const [shown, setShown] = useState(PAGE)
  const all = summaries
    .flatMap((summary) => {
      const months = monthsOfPayments(summary.months)
      return summary.payments.map((payment) => ({
        payment,
        summary,
        months: (months.get(payment.id) ?? []).map(({ month }) => month),
      }))
    })
    .sort(
      (a, b) =>
        b.payment.day.localeCompare(a.payment.day) ||
        (b.payment.time ?? "").localeCompare(a.payment.time ?? "") ||
        b.payment.createdAt.localeCompare(a.payment.createdAt)
    )
  const years = new Set(all.map(({ payment }) => payment.day.slice(0, 4)))
  return (
    <>
      <ul className="divide-y">
        {all.slice(0, shown).map((row, at) => {
          const its = row.payment.day.slice(0, 4)
          const isNewYear =
            years.size > 1 && all[at - 1]?.payment.day.slice(0, 4) !== its
          return [
            isNewYear && (
              <li
                key={its}
                className="bg-muted/40 px-4 py-1.5 text-xs font-medium text-muted-foreground"
              >
                {its}
              </li>
            ),
            <PaymentRow
              key={row.payment.id}
              {...row}
              named={Boolean(onOpen)}
              onOpen={onOpen}
            />,
          ]
        })}
      </ul>
      {all.length > shown && (
        <div className="border-t p-2 text-center">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShown((count) => count + PAGE)}
          >
            Show {Math.min(PAGE, all.length - shown)} more of{" "}
            {all.length - shown}
          </Button>
        </div>
      )}
    </>
  )
}
