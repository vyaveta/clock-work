"use client"

import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { addPayee, editPayee } from "../client/api"
import { useMoney } from "../hooks/use-money"
import { formatMoney, parseAmount, symbolOf, toMajor } from "../lib/amount"
import {
  addMonths,
  monthName,
  monthOf,
  monthsFrom,
  rateIn,
  withRate,
} from "../lib/months"
import { payeeShape } from "../lib/shapes"
import { KINDS, KIND_IDS, LIMITS, type PayeeKind } from "../options"
import type { Payee, PayeeDraft } from "../types"
import { MonthSelect } from "./month-select"

export type PayeeStart = {
  /** The one to change. */
  payee?: Payee
  /** What is filled in already, like what Pika suggested. */
  draft?: PayeeDraft
  /** Takes what was written instead of saving it here. False: it didn't work, and the form stays open. */
  onDone?: (draft: PayeeDraft) => Promise<boolean>
  onSaved?: (id: string) => void
}

/** How far back a first month can be picked. */
const BACK = 36

/** Someone or something to pay: a new one, or one to change. */
export function PayeeForm({
  start: { payee, draft = payee, onDone, onSaved },
  onClose,
}: {
  start: PayeeStart
  onClose: () => void
}) {
  const { currency, today, change, money } = useMoney()
  const id = useId()
  const now = monthOf(today)
  const plain = (amount: number | null | undefined) =>
    amount ? String(toMajor(amount, currency)) : ""
  const before = draft?.rates.length ? rateIn(draft, now) : null

  const [name, setName] = useState(draft?.name ?? "")
  const [kind, setKind] = useState<PayeeKind>(draft?.kind ?? "total")
  const [total, setTotal] = useState(plain(draft?.total))
  const [monthly, setMonthly] = useState(plain(before))
  /** For a changed amount: since when. Null: it was always that much. */
  const [since, setSince] = useState<string | null>(now)
  const [dueDay, setDueDay] = useState(draft?.dueDay ? `${draft.dueDay}` : "")
  const [first, setFirst] = useState<string | null>(draft ? draft.start : now)
  const [until, setUntil] = useState<string | null>(draft?.until ?? null)
  const [note, setNote] = useState(draft?.note ?? "")
  const [problem, setProblem] = useState("")
  const [busy, setBusy] = useState(false)

  const typed = parseAmount(monthly, currency)
  const isNewRate =
    Boolean(payee) && before !== null && typed !== null && typed !== before

  const save = async () => {
    const amount = parseAmount(total, currency)
    if (kind === "total" && amount === null)
      return setProblem("Write how much it is in all, like 22000.")
    if (kind === "monthly" && typed === null)
      return setProblem("Write how much it is a month, like 12000.")
    const from = first ?? now
    const rates =
      kind !== "monthly" || typed === null
        ? []
        : isNewRate && since
          ? withRate(draft!.rates, since, typed)
          : isNewRate || !draft?.rates.length || !payee
            ? [{ from, amount: typed }]
            : draft.rates
    const read = payeeShape.safeParse({
      name,
      kind,
      total: amount,
      rates,
      dueDay: dueDay ? Number(dueDay) : null,
      start: first,
      until,
      note,
    })
    if (!read.success) return setProblem(read.error.issues[0].message)
    const same = (one: string) => one.trim().toLowerCase()
    // Pika and other apps go by the name, so two with the same one would get mixed up.
    if (
      money.payees.some(
        (one) => one.id !== payee?.id && same(one.name) === same(read.data.name)
      )
    )
      return setProblem(`${read.data.name} is on your list already.`)
    setProblem("")
    setBusy(true)
    const had = new Set(money.payees.map(({ id }) => id))
    if (onDone) {
      if (await onDone(read.data)) return onClose()
    } else {
      const next = await change(() =>
        payee ? editPayee(payee.id, read.data) : addPayee(read.data)
      )
      if (next) {
        const made = payee ?? next.payees.find(({ id }) => !had.has(id))
        onClose()
        if (made) onSaved?.(made.id)
        return
      }
    }
    setBusy(false)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {payee ? `Change ${payee.name}` : "Who or what do you pay?"}
          </DialogTitle>
          <DialogDescription>
            {payee
              ? "The payments stay as they are."
              : "Each has its own history, chart and proof."}
          </DialogDescription>
        </DialogHeader>
        <form
          id={id}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-name`}>Name</Label>
            <Input
              id={`${id}-name`}
              autoFocus
              value={name}
              maxLength={LIMITS.name}
              placeholder="Dentist"
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <fieldset className="space-y-1.5">
            <legend className="mb-1.5 text-sm font-medium">
              How do you pay it?
            </legend>
            <RadioGroup
              value={kind}
              onValueChange={(value) => setKind(value as PayeeKind)}
              className="gap-2"
            >
              {KIND_IDS.map((one) => (
                <Label
                  key={one}
                  htmlFor={`${id}-${one}`}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal has-data-[state=checked]:border-primary/50 has-data-[state=checked]:bg-primary/5"
                >
                  <RadioGroupItem
                    id={`${id}-${one}`}
                    value={one}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="block font-medium">
                      {KINDS[one].label}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {KINDS[one].about}. {KINDS[one].example}
                    </span>
                  </span>
                </Label>
              ))}
            </RadioGroup>
          </fieldset>
          {kind === "total" && (
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-total`}>
                How much in all ({symbolOf(currency)})
              </Label>
              <Input
                id={`${id}-total`}
                inputMode="decimal"
                value={total}
                placeholder="22000"
                onChange={(event) => setTotal(event.target.value)}
              />
            </div>
          )}
          {kind === "monthly" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor={`${id}-monthly`}>
                    A month ({symbolOf(currency)})
                  </Label>
                  <Input
                    id={`${id}-monthly`}
                    inputMode="decimal"
                    value={monthly}
                    placeholder="12000"
                    onChange={(event) => setMonthly(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${id}-due`}>Due by day</Label>
                  <Input
                    id={`${id}-due`}
                    type="number"
                    min={1}
                    max={31}
                    value={dueDay}
                    placeholder="End of month"
                    onChange={(event) => setDueDay(event.target.value)}
                  />
                </div>
              </div>
              {isNewRate && (
                <div className="space-y-1.5 rounded-lg bg-muted/60 p-3">
                  <Label htmlFor={`${id}-since`}>
                    {formatMoney(typed!, currency)} instead of{" "}
                    {formatMoney(before!, currency)} since
                  </Label>
                  <MonthSelect
                    id={`${id}-since`}
                    value={since}
                    onChange={setSince}
                    none="The beginning"
                    months={monthsFrom(
                      addMonths(now, -BACK),
                      addMonths(now, 3)
                    ).reverse()}
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor={`${id}-first`}>First month</Label>
                  <MonthSelect
                    id={`${id}-first`}
                    value={first}
                    onChange={setFirst}
                    none="Of the first payment"
                    months={monthsFrom(
                      addMonths(now, -BACK),
                      addMonths(now, 2)
                    ).reverse()}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${id}-until`}>Last month</Label>
                  <MonthSelect
                    id={`${id}-until`}
                    value={until}
                    onChange={setUntil}
                    none="It goes on"
                    months={monthsFrom(
                      first ?? addMonths(now, -BACK),
                      addMonths(now, 24)
                    )}
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Every month from {first ? monthName(first, today) : "the first"}{" "}
                on is checked: paid, partly paid or open.
              </p>
            </>
          )}
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-note`}>Note, if you like</Label>
            <Textarea
              id={`${id}-note`}
              value={note}
              rows={2}
              maxLength={LIMITS.note}
              placeholder="Braces, one visit a month"
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={id} disabled={busy}>
            {busy && <Spinner />}
            {onDone ? "Use this" : payee ? "Save" : "Add"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
