"use client"

import { useQuery } from "@tanstack/react-query"
import { WhenOpen } from "@/features/sidebar/components/sidebar-context"
import { aiStateOf } from "@/features/documents/components/get-ready"
import { openPanel } from "@/features/pika/client/panel"
import { useNewKey } from "@/features/pika/hooks/use-new-key"
import { usePikaSetup } from "@/features/pika/hooks/use-pika-setup"
import { useTRPC } from "@/trpc/client"
import { QUESTS_PAGE } from "../options"
import type { QuestsOverview } from "../server/overview"
import { GetReady } from "./get-ready"
import { QuestsView } from "./quests-view"

/** Life Quests: getting a database ready first, and then everything that is in it. */
export function QuestsHome({ initial }: { initial: QuestsOverview }) {
  const trpc = useTRPC()
  const { data: overview } = useQuery(
    trpc.quests.overview.queryOptions(undefined, { initialData: initial })
  )
  const setup = usePikaSetup()
  useNewKey(setup, `${QUESTS_PAGE}?tab=talk`)
  const ai = aiStateOf(setup)
  const { place } = overview
  return (
    // The music button floats over the end of the page.
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Life Quests
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          What you want to get done in life, as quests with small steps. Tick
          them off, earn points, and get reminded at the right time.{" "}
          <WhenOpen page="/pika">
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => openPanel("How do life quests work?")}
            >
              Ask Pika how it works
            </button>
          </WhenOpen>
        </p>
      </header>
      {place.kind === "ready" ? (
        // Another database has other quests, so the page starts anew with it.
        <QuestsView
          key={place.database.id}
          overview={overview}
          setup={setup}
          ai={ai}
        />
      ) : (
        <GetReady overview={overview} ai={ai} />
      )}
    </div>
  )
}
