"use client"

import { useEffect } from "react"
import { WhenOpen } from "@/features/sidebar/components/sidebar-context"
import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { SparklesIcon } from "lucide-react"
import { toast } from "sonner"
import { ErrorState } from "@/components/error/error-state"
import { Skeleton } from "@/components/ui/skeleton"
import type { Connected } from "@/features/databases/server/connected"
import {
  aiStateOf,
  ConnectAi,
  HowTo,
  type AiState,
} from "@/features/documents/components/get-ready"
import { LearningNav } from "@/features/learning/components/learning-nav"
import { openPanel } from "@/features/pika/client/panel"
import { useNewKey } from "@/features/pika/hooks/use-new-key"
import { usePikaSetup } from "@/features/pika/hooks/use-pika-setup"
import { CODEBASES_PAGE } from "@/features/pika/lib/guides"
import { useTRPC } from "@/trpc/client"
import { createCodebase, isLost } from "../client/api"
import { codebaseOptions, listOptions } from "../client/queries"
import { useUploads } from "../hooks/use-uploads"
import { CodebaseList } from "./codebase-list"
import { DatabaseList, GetReady, NEW_AI, type Overview } from "./get-ready"
import type { Chosen } from "./review"
import { TakeIn } from "./take-in"

/** Adding code, and what was added before, once there is a database for it. */
function Codebases({
  database,
  others,
  ai,
}: {
  database: Connected
  others: Connected[]
  ai: AiState
}) {
  const router = useRouter()
  const trpc = useTRPC()
  const client = useQueryClient()
  const { start } = useUploads()
  const list = useQuery(listOptions(database.id))

  // The page then asks for the database again.
  const isGone = isLost(list.error)
  useEffect(() => {
    if (isGone)
      void client.invalidateQueries(trpc.codebases.overview.pathFilter())
  }, [isGone, client, trpc])

  const create = useMutation({
    mutationFn: async ({ name, files, gone }: Chosen) => {
      const { id } = await createCodebase(name)
      // Its page shows how far it is, so there is nothing to ask the server for yet.
      client.setQueryData(codebaseOptions(id).queryKey, {
        id,
        name,
        graph: null,
        notes: [],
        talk: [],
      })
      void start({ id, name, files, gone })
      return id
    },
    onSuccess: (id) => {
      void client.invalidateQueries({ queryKey: ["codebases"] })
      router.push(`${CODEBASES_PAGE}/${id}`)
    },
    onError: (error) =>
      toast.error("That couldn't be added", { description: error.message }),
  })

  return (
    <>
      {(ai.kind === "none" || ai.kind === "unused") && (
        <section className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm">
          <SparklesIcon aria-hidden className="size-4 shrink-0 text-primary" />
          <p className="min-w-0 flex-1 basis-64">
            {ai.kind === "unused"
              ? `You have a ${ai.name} key. Pika can explain your code with it.`
              : "Connect an AI, so Pika can explain your code. The diagrams work without one. Gemini has a free tier."}
          </p>
          <ConnectAi ai={ai} href={NEW_AI} />
        </section>
      )}
      <TakeIn isBusy={create.isPending} onReady={create.mutate} />
      {list.isPending ? (
        <div role="status" className="space-y-3">
          <span className="sr-only">Opening your database</span>
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
        </div>
      ) : list.error ? (
        !isGone && (
          <ErrorState
            compact
            title="Your codebases could not be opened"
            description={list.error.message}
            error={list.error}
            onRetry={() => void list.refetch()}
            retry
          />
        )
      ) : (
        list.data.length > 0 && (
          <section className="space-y-3" aria-label="Your codebases">
            <h2 className="font-medium">Your codebases</h2>
            <CodebaseList codebases={list.data} />
          </section>
        )
      )}
      <div className="space-y-2 text-xs text-muted-foreground">
        <p>
          Everything here is kept in your own database,{" "}
          <span className="font-medium text-foreground">{database.name}</span>{" "}
          <span className="break-all">({database.address})</span>.
        </p>
        {others.length > 0 && (
          <HowTo label="Use another database">
            <div className="max-w-xl space-y-2">
              <p>What is in this one stays there, for when you come back.</p>
              <DatabaseList databases={others} />
            </div>
          </HowTo>
        )}
      </div>
    </>
  )
}

/** The page with someone's codebases: getting ready, adding code, and opening one. */
export function CodebasesHome({ initial }: { initial: Overview }) {
  const trpc = useTRPC()
  const { data: overview } = useQuery(
    trpc.codebases.overview.queryOptions(undefined, { initialData: initial })
  )
  const setup = usePikaSetup()
  useNewKey(setup, CODEBASES_PAGE)
  const ai = aiStateOf(setup)
  const { place, databases } = overview
  return (
    // The music button floats over the end of the page.
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <LearningNav current="codebases" />
      <header>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Codebases
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Add some code or a readme. Pika draws how it fits together, explains
          each part, and answers your questions about it.{" "}
          <WhenOpen page="/pika">
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => openPanel("How do codebases work?")}
            >
              Ask Pika how it works
            </button>
          </WhenOpen>
        </p>
      </header>
      {place.kind === "ready" ? (
        <Codebases
          // Another database has other codebases.
          key={place.database.id}
          database={place.database}
          others={databases.filter(({ id }) => id !== place.database.id)}
          ai={ai}
        />
      ) : (
        <GetReady overview={overview} ai={ai} />
      )}
    </div>
  )
}
