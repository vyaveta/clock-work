"use client"

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  type ReactNode,
} from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import type { AiState } from "@/features/documents/components/get-ready"
import { useToday } from "@/features/learning/components/use-today"
import type { PikaSetup } from "@/features/pika/hooks/use-pika-setup"
import { useTRPC } from "@/trpc/client"
import { isLost, openMoney, zoneHere, type Opened } from "../client/api"
import { currencyOf } from "../lib/region"
import { summarizeAll, type Summary } from "../lib/summary"
import type { MoneyOverview } from "../server/home"

/** What is in the database, as it is now. Every change answers with all of it. */
export function useLedger(overview: MoneyOverview) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const place =
    overview.place.kind === "ready" ? overview.place.database.id : ""
  const queryKey = useMemo(() => ["money", place], [place])
  const query = useQuery({
    queryKey,
    queryFn: () => openMoney(overview.currency ? null : currencyOf(zoneHere())),
    enabled: place !== "",
    staleTime: 30_000,
    retry: (count, error) => !isLost(error) && count < 1,
  })
  const set = useCallback(
    (money: Opened) => {
      // An older answer that is still on its way would undo this on the screen.
      void queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData(queryKey, money)
    },
    [queryClient, queryKey]
  )
  const lost = useCallback(
    () => queryClient.invalidateQueries(trpc.money.overview.pathFilter()),
    [queryClient, trpc]
  )
  return { ...query, set, lost }
}

type Work = () => Promise<Opened>

export type Money = {
  overview: MoneyOverview
  setup: PikaSetup
  ai: AiState
  money: Opened
  currency: string
  /** The person's own day. */
  today: string
  /** Everyone on the list, whoever is owed something first. */
  all: Summary[]
  /** Changes something. Null: it didn't work, and the person was told. */
  change: (work: Work) => Promise<Opened | null>
  /** What the chat brought back. */
  set: (money: Opened) => void
}

const Context = createContext<Money | null>(null)

export function useMoney() {
  const money = useContext(Context)
  if (!money) throw new Error("useMoney is for inside of MoneyProvider")
  return money
}

export function MoneyProvider({
  overview,
  setup,
  ai,
  money,
  set,
  lost,
  children,
}: Pick<Money, "overview" | "setup" | "ai" | "money" | "set"> & {
  lost: () => unknown
  children: ReactNode
}) {
  const today = useToday()
  /** One after another: every answer is the whole list, so an older one must not come last. */
  const line = useRef<Promise<unknown>>(Promise.resolve())
  const change = useCallback(
    async (work: Work) => {
      const mine = line.current.then(work)
      line.current = mine.catch(() => undefined)
      try {
        const next = await mine
        set(next)
        return next
      } catch (error) {
        if (isLost(error)) lost()
        toast.error("That didn't work", {
          description: (error as Error).message,
        })
        return null
      }
    },
    [set, lost]
  )
  const all = useMemo(
    () => (today ? summarizeAll(money, today) : []),
    [money, today]
  )
  const value = useMemo(
    () => ({
      overview,
      setup,
      ai,
      money,
      currency: money.currency,
      today,
      all,
      change,
      set,
    }),
    [overview, setup, ai, money, today, all, change, set]
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}
