"use client"

import { useQuery } from "@tanstack/react-query"
import { RotateCcwIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { aiStateOf } from "@/features/documents/components/get-ready"
import { useNewKey } from "@/features/pika/hooks/use-new-key"
import { usePikaSetup } from "@/features/pika/hooks/use-pika-setup"
import { useTRPC } from "@/trpc/client"
import { MoneyProvider, useLedger } from "../hooks/use-money"
import { CHAT_PAGE } from "../options"
import type { MoneyOverview } from "../server/home"
import { ChatView } from "./chat-view"
import { GetReady } from "./get-ready"
import { MoneyView } from "./money-view"

/** Money and its chat: getting a database ready first, and then everything that is in it. */
export function MoneyHome({
  initial,
  page,
}: {
  initial: MoneyOverview
  page: "money" | "chat"
}) {
  const trpc = useTRPC()
  const { data: overview } = useQuery(
    trpc.money.overview.queryOptions(undefined, { initialData: initial })
  )
  const setup = usePikaSetup()
  useNewKey(setup, CHAT_PAGE)
  const ai = aiStateOf(setup)
  const ledger = useLedger(overview)
  const { place } = overview

  if (place.kind !== "ready")
    return (
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
        <Title />
        <GetReady overview={overview} ai={ai} />
      </div>
    )
  if (!ledger.data)
    return (
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
        <Title />
        {ledger.error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/40 bg-card p-4 text-sm"
          >
            <p className="min-w-0 flex-1 basis-60">{ledger.error.message}</p>
            <Button
              size="sm"
              variant="outline"
              disabled={ledger.isFetching}
              onClick={() => void ledger.refetch()}
            >
              <RotateCcwIcon />
              Try again
            </Button>
          </div>
        ) : (
          <div role="status" className="space-y-4">
            <span className="sr-only">Opening your payments</span>
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-56 w-full rounded-xl" />
            <Skeleton className="h-40 w-full rounded-xl" />
          </div>
        )}
      </div>
    )
  return (
    // Another database has other payments, so the page starts anew with it.
    <MoneyProvider
      key={place.database.id}
      overview={overview}
      setup={setup}
      ai={ai}
      money={ledger.data}
      set={ledger.set}
      lost={ledger.lost}
    >
      {page === "chat" ? <ChatView /> : <MoneyView />}
    </MoneyProvider>
  )
}

const Title = () => (
  <header>
    <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Money</h1>
    <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
      Who you paid, how much and when, with the proof. Send Pika a screenshot,
      and it writes the payment down.
    </p>
  </header>
)
