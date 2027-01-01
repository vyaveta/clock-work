"use client"

import { useId, useRef, useState } from "react"
import { ImagePlusIcon, InfoIcon, XIcon } from "lucide-react"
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import {
  addPayment,
  editPayment,
  fileAt,
  readScreenshot,
  type Upload,
} from "../client/api"
import { pictureIn, previewOf, shrink } from "../client/image"
import { useMoney } from "../hooks/use-money"
import { formatMoney, parseAmount, symbolOf, toMajor } from "../lib/amount"
import { addMonths, longMonth, monthOf, monthsFrom } from "../lib/months"
import { paymentShape } from "../lib/shapes"
import { LIMITS, METHODS } from "../options"
import type { Payment, PaymentDraft } from "../types"
import { MonthSelect } from "./month-select"
import { PayeeForm } from "./payee-form"

export type PaymentStart = {
  /** The one to change. */
  payment?: Payment
  /** What is filled in already. */
  draft?: Partial<PaymentDraft>
  /** Takes what was written instead of saving it here. False: it didn't work, and the form stays open. */
  onDone?: (draft: PaymentDraft) => Promise<boolean>
  /** For someone who is not on the list yet, whose name can't be changed here. */
  forNew?: string
}

const NEW = "new"

/** A payment: a new one, or one to change. A screenshot fills it in. */
export function PaymentForm({
  start: { payment, draft = payment ?? {}, onDone, forNew },
  onClose,
}: {
  start: PaymentStart
  onClose: () => void
}) {
  const { currency, today, change, all, ai } = useMoney()
  const id = useId()
  const [payee, setPayee] = useState(
    draft.payee ?? (all.length === 1 ? all[0].payee.id : "")
  )
  const [amount, setAmount] = useState(
    draft.amount ? String(toMajor(draft.amount, currency)) : ""
  )
  const [day, setDay] = useState(draft.day ?? today)
  const [time, setTime] = useState(draft.time ?? "")
  const [month, setMonth] = useState(draft.month ?? null)
  const [method, setMethod] = useState(draft.method ?? "")
  const [txn, setTxn] = useState(draft.txn ?? "")
  const [google, setGoogle] = useState(draft.google ?? "")
  const [paidTo, setPaidTo] = useState(draft.paidTo ?? "")
  const [note, setNote] = useState(draft.note ?? "")
  const [image, setImage] = useState<Upload | null>(null)
  const [reading, setReading] = useState(false)
  /** What came of the screenshot, or what is wrong with the form. */
  const [told, setTold] = useState("")
  const [problem, setProblem] = useState("")
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  /** The latest picture counts, should two be read at once. */
  const turn = useRef(0)

  const isNew = !payment && !onDone
  const canSee = ai.kind === "ready" || ai.kind === "resting"
  const chosen = all.find((one) => one.payee.id === payee)
  const isMonthly = chosen?.payee.kind === "monthly"
  const nextOpen = chosen?.months.find(({ left }) => left > 0)?.month

  const fill = async (file: File | null) => {
    if (!file) return
    const mine = ++turn.current
    setProblem("")
    setTold("")
    setReading(true)
    try {
      const picture = await shrink(file)
      if (mine !== turn.current) return
      setImage(picture)
      if (!canSee) {
        setTold("It is kept with the payment. Connect an AI to have it read.")
        return
      }
      const {
        seen: { by, receipt },
      } = await readScreenshot(picture, null)
      if (mine !== turn.current) return
      if (!receipt) {
        setTold(
          `${by} found no payment in it. It is kept with what you write here.`
        )
        return
      }
      const isOther = receipt.currency && receipt.currency !== currency
      if (receipt.amount && !isOther)
        setAmount(String(toMajor(receipt.amount, currency)))
      if (receipt.day) setDay(receipt.day)
      if (receipt.time) setTime(receipt.time)
      if (receipt.method) setMethod(receipt.method)
      if (receipt.txn) setTxn(receipt.txn)
      if (receipt.google) setGoogle(receipt.google)
      if (receipt.paidTo) setPaidTo(receipt.paidTo)
      if (receipt.note) setNote((before) => before || receipt.note)
      setTold(
        receipt.status === "failed"
          ? "Careful: the screenshot says that this payment failed."
          : receipt.status === "pending"
            ? "Careful: the screenshot says that this payment is still pending."
            : isOther
              ? `It is in ${receipt.currency}, so write the amount in ${currency} yourself.`
              : `Read by ${by}. Check the numbers before you save.`
      )
    } catch (error) {
      if (mine === turn.current) setProblem((error as Error).message)
    } finally {
      if (mine === turn.current) setReading(false)
    }
  }

  const save = async () => {
    const minor = parseAmount(amount, currency)
    if (!payee && !forNew) return setProblem("Choose who it was for.")
    if (minor === null) return setProblem("Write the amount, like 500.")
    if (day > today) return setProblem("That day is still to come.")
    const read = paymentShape.safeParse({
      payee: payee || NEW,
      amount: minor,
      day,
      time: time || null,
      month: isMonthly || forNew ? month : null,
      method,
      txn,
      google,
      paidTo,
      note,
    })
    if (!read.success) return setProblem(read.error.issues[0].message)
    setProblem("")
    setBusy(true)
    const done = onDone
      ? await onDone(read.data)
      : await change(() =>
          payment
            ? editPayment(payment.id, read.data)
            : addPayment(read.data, image)
        )
    if (done) return onClose()
    setBusy(false)
  }

  if (adding)
    return (
      <PayeeForm
        start={{ onSaved: setPayee }}
        onClose={() => setAdding(false)}
      />
    )
  const shown = image
    ? previewOf(image)
    : payment?.file
      ? fileAt(payment.file)
      : ""
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        onPaste={(event) => {
          const file = isNew && pictureIn(event.clipboardData.files)
          if (!file) return
          event.preventDefault()
          void fill(file)
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {payment || onDone ? "Change the payment" : "Add a payment"}
          </DialogTitle>
          <DialogDescription>
            {isNew
              ? "Pick the screenshot and the rest fills itself in, or write it down."
              : onDone
                ? "It is saved when you press Save on the card."
                : "What you change here counts in every chart at once."}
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
          {isNew && (
            <div
              className="flex items-center gap-3 rounded-lg border border-dashed p-3"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault()
                void fill(pictureIn(event.dataTransfer.files))
              }}
            >
              {shown && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={shown}
                  alt="The screenshot"
                  className="h-16 w-10 shrink-0 rounded object-cover object-top"
                />
              )}
              <div className="min-w-0 flex-1 text-xs text-muted-foreground">
                {reading ? (
                  <span role="status" className="flex items-center gap-2">
                    <Spinner />
                    Reading the screenshot…
                  </span>
                ) : (
                  told || "A screenshot of Google Pay, PhonePe or your bank"
                )}
              </div>
              {image && !reading && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Leave the screenshot out"
                  onClick={() => {
                    setImage(null)
                    setTold("")
                  }}
                >
                  <XIcon />
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={reading}
                onClick={() => picker.current?.click()}
              >
                <ImagePlusIcon />
                {image ? "Another" : "Choose"}
              </Button>
              <input
                ref={picker}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                  void fill(pictureIn(event.target.files))
                  event.target.value = ""
                }}
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-payee`}>For</Label>
            {forNew ? (
              <p id={`${id}-payee`} className="text-sm">
                {forNew} <span className="text-muted-foreground">(new)</span>
              </p>
            ) : (
              <Select
                value={payee}
                onValueChange={(value) => {
                  if (value === NEW) return setAdding(true)
                  setPayee(value)
                  setMonth(null)
                }}
              >
                <SelectTrigger id={`${id}-payee`} className="w-full">
                  <SelectValue placeholder="Who did you pay?" />
                </SelectTrigger>
                <SelectContent position="popper" className="max-h-72">
                  {all.map((one) => (
                    <SelectItem key={one.payee.id} value={one.payee.id}>
                      {one.payee.name}
                    </SelectItem>
                  ))}
                  <SelectItem value={NEW}>Someone new…</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-amount`}>
              Amount ({symbolOf(currency)})
            </Label>
            <Input
              id={`${id}-amount`}
              inputMode="decimal"
              value={amount}
              placeholder="500"
              className="text-lg font-medium sm:text-lg"
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-day`}>Day</Label>
              <Input
                id={`${id}-day`}
                type="date"
                max={today}
                value={day}
                onChange={(event) => setDay(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-time`}>Time</Label>
              <Input
                id={`${id}-time`}
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value)}
              />
            </div>
          </div>
          {isMonthly && (
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-month`}>For which month</Label>
              <MonthSelect
                id={`${id}-month`}
                value={month}
                onChange={setMonth}
                none={`The oldest open one${nextOpen && !payment ? ` (${longMonth(nextOpen)})` : ""}`}
                months={monthsFrom(
                  chosen.months[0]?.month ?? monthOf(today),
                  addMonths(monthOf(today), 6)
                ).reverse()}
                name={(one) => {
                  const line = chosen.months.find(({ month }) => month === one)
                  return line?.paid
                    ? `${longMonth(one)}: ${formatMoney(line.paid, currency)} paid`
                    : longMonth(one)
                }}
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-method`}>Paid with</Label>
            <Input
              id={`${id}-method`}
              list={`${id}-methods`}
              value={method}
              maxLength={40}
              placeholder="Google Pay"
              onChange={(event) => setMethod(event.target.value)}
            />
            <datalist id={`${id}-methods`}>
              {METHODS.map((one) => (
                <option key={one} value={one} />
              ))}
            </datalist>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-txn`}>UPI transaction ID</Label>
              <Input
                id={`${id}-txn`}
                value={txn}
                maxLength={LIMITS.reference}
                autoComplete="off"
                onChange={(event) => setTxn(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-google`}>Google transaction ID</Label>
              <Input
                id={`${id}-google`}
                value={google}
                maxLength={LIMITS.reference}
                autoComplete="off"
                onChange={(event) => setGoogle(event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-to`}>Name on the receipt</Label>
            <Input
              id={`${id}-to`}
              value={paidTo}
              maxLength={LIMITS.paidTo}
              autoComplete="off"
              onChange={(event) => setPaidTo(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-note`}>Note</Label>
            <Input
              id={`${id}-note`}
              value={note}
              maxLength={LIMITS.note}
              placeholder="Second visit"
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          {problem && (
            <p
              role="alert"
              className="flex items-start gap-2 text-sm text-destructive"
            >
              <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
              {problem}
            </p>
          )}
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={id} disabled={busy || reading}>
            {busy && <Spinner />}
            {payment ? "Save" : onDone ? "Use this" : "Add payment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
