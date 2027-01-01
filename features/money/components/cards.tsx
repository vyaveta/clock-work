"use client"

import { useState, type ReactNode } from "react"
import Link from "next/link"
import { CheckIcon, CircleSlashIcon, PencilIcon, Undo2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Meter } from "@/features/learning/components/figures"
import { cn } from "@/lib/utils"
import { useEdit } from "../hooks/use-edit"
import { useMoney } from "../hooks/use-money"
import { formatMoney } from "../lib/amount"
import { longMonth, rateIn } from "../lib/months"
import { monthsOfPayments, whenPaid } from "../lib/summary"
import { KINDS, MONEY_PAGE } from "../options"
import type { Card, Change, PayeeDraft, PaymentDraft } from "../types"
import { CopyButton } from "./copy-button"
import { standing } from "./payee-card"
import { PayeeIcon } from "./payee-icon"

const pageOf = (payee: string) => `${MONEY_PAGE}?to=${payee}`

function Shell({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "w-full max-w-md overflow-hidden rounded-xl border bg-card text-sm",
        className
      )}
    >
      {children}
    </div>
  )
}

/** What a payment says, line by line. */
function PaymentFacts({
  payment,
  months,
}: {
  payment: Omit<PaymentDraft, "payee">
  months?: string[]
}) {
  const forMonths = months ?? (payment.month ? [payment.month] : [])
  const lines: [string, string, boolean?][] = [
    ["When", whenPaid(payment)],
    ["For", forMonths.map(longMonth).join(" and ")],
    ["With", payment.method],
    ["To", payment.paidTo],
    ["UPI ID", payment.txn, true],
    ["Google ID", payment.google, true],
    ["Note", payment.note],
  ]
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
      {lines.map(([name, value, copies]) =>
        value ? (
          <div key={name} className="contents">
            <dt className="text-muted-foreground">{name}</dt>
            <dd
              className={cn(
                "flex min-w-0 items-center gap-1 break-words",
                copies && "font-mono"
              )}
            >
              <span className="min-w-0 break-words">{value}</span>
              {copies && (
                <CopyButton
                  text={value}
                  label={`the ${name}`}
                  className="-my-1"
                />
              )}
            </dd>
          </div>
        ) : null
      )}
    </dl>
  )
}

/** What someone on the list is paid, in one line. */
function payeeLine(draft: PayeeDraft, currency: string, month: string) {
  const money = (amount: number) => formatMoney(amount, currency)
  if (draft.kind === "total") return `${money(draft.total ?? 0)} in all`
  if (draft.kind === "monthly")
    return `${money(rateIn(draft, month))} a month${draft.dueDay ? `, by day ${draft.dueDay}` : ""}${draft.start ? `, since ${longMonth(draft.start)}` : ""}`
  return KINDS.open.label
}

function SavedCard({ id }: { id: string }) {
  const { all, currency } = useMoney()
  const { writePayment, dropPayment } = useEdit()
  const [busy, setBusy] = useState(false)
  const summary = all.find(({ payments }) =>
    payments.some((one) => one.id === id)
  )
  const payment = summary?.payments.find((one) => one.id === id)
  if (!summary || !payment)
    return (
      <Shell className="flex items-center gap-2 px-3 py-2.5 text-muted-foreground">
        <CircleSlashIcon aria-hidden className="size-4" />
        This payment was deleted.
      </Shell>
    )
  const months = (monthsOfPayments(summary.months).get(id) ?? []).map(
    ({ month }) => month
  )
  return (
    <Shell>
      <div className="flex items-center gap-2 bg-primary/10 px-3 py-2 font-medium text-primary">
        <CheckIcon aria-hidden className="size-4" />
        Saved for {summary.payee.name}
      </div>
      <div className="space-y-2.5 p-3">
        <p className="text-xl font-semibold">
          {formatMoney(payment.amount, currency)}
        </p>
        <PaymentFacts payment={payment} months={months} />
        <div className="-mx-1 flex flex-wrap gap-1 border-t pt-2">
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setBusy(true)
              void dropPayment(payment).then(() => setBusy(false))
            }}
          >
            {busy ? <Spinner /> : <Undo2Icon />}
            Undo
          </Button>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => writePayment({ payment })}
          >
            <PencilIcon />
            Change
          </Button>
          <Button asChild size="xs" variant="ghost" className="ml-auto">
            <Link href={pageOf(summary.payee.id)}>See all</Link>
          </Button>
        </div>
      </div>
    </Shell>
  )
}

function StandingCard({ id }: { id: string }) {
  const { all, currency, today } = useMoney()
  const summary = all.find(({ payee }) => payee.id === id)
  if (!summary) return null
  const { payee, paid } = summary
  return (
    <Shell>
      <Link
        href={pageOf(id)}
        className="flex items-center gap-3 p-3 outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
      >
        <PayeeIcon name={payee.name} kind={payee.kind} className="size-9" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{payee.name}</span>
          <span className="block text-xs text-muted-foreground">
            {standing(summary, currency, today)}
          </span>
          {payee.kind === "total" && (
            <Meter
              value={paid}
              max={payee.total ?? 0}
              label={`${payee.name}: paid so far`}
              className="mt-1.5 h-1.5"
            />
          )}
        </span>
      </Link>
    </Shell>
  )
}

/** What a suggestion would do, in words and numbers. */
function ChangeFacts({ change }: { change: Change }) {
  const { all, money, currency, today } = useMoney()
  const amount = (minor: number) => (
    <p className="text-xl font-semibold">{formatMoney(minor, currency)}</p>
  )
  const month = today.slice(0, 7)
  switch (change.do) {
    case "pay":
      return (
        <>
          {amount(change.payment.amount)}
          <PaymentFacts payment={change.payment} />
        </>
      )
    case "fix": {
      const before = money.payments.find(({ id }) => id === change.payment)
      const name = all.find(({ payee }) => payee.id === change.draft.payee)
        ?.payee.name
      return (
        <>
          {amount(change.draft.amount)}
          {before && before.amount !== change.draft.amount && (
            <p className="text-xs text-muted-foreground">
              It was {formatMoney(before.amount, currency)}
            </p>
          )}
          {name && before?.payee !== change.draft.payee && (
            <p className="text-xs text-muted-foreground">Now for {name}</p>
          )}
          <PaymentFacts payment={change.draft} />
        </>
      )
    }
    case "remove": {
      const payment = money.payments.find(({ id }) => id === change.payment)
      return payment ? (
        <>
          {amount(payment.amount)}
          <PaymentFacts payment={payment} />
        </>
      ) : null
    }
    case "add":
      return (
        <>
          <p>
            <span className="font-medium">{change.payee.name}</span>
            <span className="block text-xs text-muted-foreground">
              {payeeLine(change.payee, currency, month)}
            </span>
          </p>
          {change.payment && (
            <div className="space-y-1.5 border-t pt-2">
              <p className="text-xs text-muted-foreground">With this payment</p>
              {amount(change.payment.amount)}
              <PaymentFacts payment={change.payment} />
            </div>
          )}
        </>
      )
    case "change":
      return (
        <p>
          <span className="font-medium">{change.draft.name}</span>
          <span className="block text-xs text-muted-foreground">
            {payeeLine(change.draft, currency, month)}
          </span>
        </p>
      )
  }
}

type Press = (
  card: number,
  what: "take" | "decline",
  edited?: Change
) => Promise<boolean>

function OfferCard({
  card,
  at,
  onPress,
}: {
  card: Extract<Card, { kind: "offer" }>
  at: number
  onPress: Press
}) {
  const { writePayment, writePayee } = useEdit()
  const [edited, setEdited] = useState<Change | null>(null)
  const [busy, setBusy] = useState<"take" | "decline" | null>(null)
  const change = edited ?? card.change
  const press = async (what: "take" | "decline") => {
    setBusy(what)
    await onPress(at, what, what === "take" && edited ? edited : undefined)
    setBusy(null)
  }
  if (card.state === "taken" && card.made?.payment && change.do !== "remove")
    return <SavedCard id={card.made.payment} />
  if (card.state !== "open")
    return (
      <Shell className="flex items-center gap-2 px-3 py-2.5 text-muted-foreground">
        {card.state === "taken" ? (
          <CheckIcon aria-hidden className="size-4 shrink-0 text-primary" />
        ) : (
          <CircleSlashIcon aria-hidden className="size-4 shrink-0" />
        )}
        <span className="min-w-0 flex-1 break-words">
          {card.label}: {card.state === "taken" ? "done" : "left out"}
        </span>
        {card.state === "taken" && card.made && change.do !== "remove" && (
          <Button asChild size="xs" variant="ghost">
            <Link href={pageOf(card.made.payee)}>Open</Link>
          </Button>
        )}
      </Shell>
    )

  const editPayment = () => {
    if (change.do === "pay")
      writePayment({
        draft: change.payment,
        onDone: async (payment) => {
          setEdited({ ...change, payment })
          return true
        },
      })
    else if (change.do === "fix")
      writePayment({
        draft: change.draft,
        onDone: async (draft) => {
          setEdited({ ...change, draft })
          return true
        },
      })
    else if (change.do === "add" && change.payment)
      writePayment({
        draft: change.payment,
        forNew: change.payee.name,
        onDone: async (payment) => {
          // Who it is for comes from the one that is added with it.
          setEdited({ ...change, payment })
          return true
        },
      })
  }
  const editPayee = () => {
    if (change.do === "add")
      writePayee({
        draft: change.payee,
        onDone: async (payee) => {
          setEdited({ ...change, payee })
          return true
        },
      })
    else if (change.do === "change")
      writePayee({
        draft: change.draft,
        onDone: async (draft) => {
          setEdited({ ...change, draft })
          return true
        },
      })
  }
  const hasPayment =
    change.do === "pay" ||
    change.do === "fix" ||
    (change.do === "add" && change.payment !== null)
  const hasPayee = change.do === "add" || change.do === "change"

  return (
    <Shell className="border-primary/40">
      <div className="border-b px-3 py-2">
        <p className="font-medium break-words">{card.label}</p>
        {card.why && (
          <p className="mt-0.5 text-xs text-muted-foreground">{card.why}</p>
        )}
      </div>
      <div className="space-y-2.5 p-3">
        <ChangeFacts change={change} />
        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            size="sm"
            variant={change.do === "remove" ? "destructive" : "default"}
            disabled={busy !== null}
            onClick={() => void press("take")}
          >
            {busy === "take" ? <Spinner /> : <CheckIcon />}
            {change.do === "remove" ? "Delete it" : "Save"}
          </Button>
          {hasPayee && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy !== null}
              onClick={editPayee}
            >
              <PencilIcon />
              {hasPayment ? "Who" : "Change"}
            </Button>
          )}
          {hasPayment && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy !== null}
              onClick={editPayment}
            >
              <PencilIcon />
              {hasPayee ? "Payment" : "Change"}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            disabled={busy !== null}
            onClick={() => void press("decline")}
          >
            {busy === "decline" && <Spinner />}
            No
          </Button>
        </div>
      </div>
    </Shell>
  )
}

/** What Pika did or suggests, under its answer. */
export function Cards({ cards, onPress }: { cards: Card[]; onPress: Press }) {
  return (
    <div className="space-y-2">
      {cards.map((card, at) =>
        card.kind === "saved" ? (
          <SavedCard key={at} id={card.payment} />
        ) : card.kind === "payee" ? (
          <StandingCard key={at} id={card.payee} />
        ) : (
          <OfferCard key={at} card={card} at={at} onPress={onPress} />
        )
      )}
    </div>
  )
}
