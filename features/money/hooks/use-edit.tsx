"use client"

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { toast } from "sonner"
import * as api from "../client/api"
import { PayeeForm, type PayeeStart } from "../components/payee-form"
import { PaymentForm, type PaymentStart } from "../components/payment-form"
import { formatMoney } from "../lib/amount"
import type { Payee, Payment } from "../types"
import { useMoney } from "./use-money"

type Edit = {
  /** Opens the form for a payment: a new one, or one to change. */
  writePayment: (start?: PaymentStart) => void
  writePayee: (start?: PayeeStart) => void
  /** Deletes, and offers to bring it back. */
  dropPayment: (payment: Payment) => Promise<void>
  dropPayee: (payee: Payee) => Promise<boolean>
}
const Context = createContext<Edit | null>(null)

export function useEdit() {
  const edit = useContext(Context)
  if (!edit) throw new Error("useEdit is for inside of EditProvider")
  return edit
}

/** The two forms, which open from everywhere on the page. */
export function EditProvider({ children }: { children: ReactNode }) {
  const { change, currency } = useMoney()
  const [payment, setPayment] = useState<PaymentStart | null>(null)
  const [payee, setPayee] = useState<PayeeStart | null>(null)
  /** Counted, so that a form that opens again starts anew. */
  const [round, setRound] = useState(0)

  const writePayment = useCallback((start: PaymentStart = {}) => {
    setRound((count) => count + 1)
    setPayment(start)
  }, [])
  const writePayee = useCallback((start: PayeeStart = {}) => {
    setRound((count) => count + 1)
    setPayee(start)
  }, [])
  const dropPayment = useCallback(
    async ({ id, amount }: Payment) => {
      if (!(await change(() => api.removePayment(id)))) return
      toast.success(`Deleted the payment of ${formatMoney(amount, currency)}`, {
        action: {
          label: "Undo",
          onClick: () => void change(() => api.restorePayment(id)),
        },
      })
    },
    [change, currency]
  )
  const dropPayee = useCallback(
    async ({ id, name }: Payee) => {
      if (!(await change(() => api.removePayee(id)))) return false
      toast.success(`Deleted ${name}, with its payments`, {
        action: {
          label: "Undo",
          onClick: () => void change(() => api.restorePayee(id)),
        },
      })
      return true
    },
    [change]
  )
  const value = useMemo(
    () => ({ writePayment, writePayee, dropPayment, dropPayee }),
    [writePayment, writePayee, dropPayment, dropPayee]
  )
  return (
    <Context.Provider value={value}>
      {children}
      {payment && (
        <PaymentForm
          key={`payment-${round}`}
          start={payment}
          onClose={() => setPayment(null)}
        />
      )}
      {payee && (
        <PayeeForm
          key={`payee-${round}`}
          start={payee}
          onClose={() => setPayee(null)}
        />
      )}
    </Context.Provider>
  )
}
