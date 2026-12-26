"use client"

import Link from "next/link"
import { useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { PickDatabase } from "@/features/databases/components/pick-database"
import type { Connected } from "@/features/databases/server/connected"
import {
  ConnectAi,
  DatabaseSteps,
  HowTo,
  Step,
  type AiState,
} from "@/features/documents/components/get-ready"
import { GuideSteps } from "@/features/pika/components/guide"
import { Orb } from "@/features/pika/components/orb"
import {
  CODEBASES_PAGE,
  GUIDES,
  newDatabaseFrom,
} from "@/features/pika/lib/guides"
import { useTRPC } from "@/trpc/client"
import { changeDatabase } from "../client/api"
import type { placeOf } from "../server/home"

export type Overview = Awaited<ReturnType<typeof placeOf>>

/** Where a key for an AI is added, to come back to the codebases afterwards. */
export const NEW_AI = "/credentials/new?type=GEMINI&for=codebases"

/** The databases someone has connected, to pick the one for their code. */
export function DatabaseList({ databases }: { databases: Connected[] }) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  return (
    <PickDatabase
      databases={databases}
      use={changeDatabase}
      onUsed={() =>
        queryClient.invalidateQueries(trpc.codebases.overview.pathFilter())
      }
    />
  )
}

/** What is needed before the first codebase: a database of the person's own, and an AI for the explanations. */
export function GetReady({
  overview: { place, databases },
  ai,
}: {
  overview: Overview
  ai: AiState
}) {
  const hasAi = ai.kind === "ready" || ai.kind === "resting"
  const isLost = place.kind === "lost"
  const about = {
    none: "Your code, its diagrams and what we say about them are kept in a database of your own. Paste its connection URL. A free one takes about two minutes to make.",
    choose:
      "You have more than one database connected. Which one should your code go in?",
    lost: `The database with your code (${isLost ? place.address : ""}) is not connected any more. Paste its connection URL again, and everything is back.`,
    ready: "",
  }[place.kind]
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center gap-4 border-b p-4 sm:p-5">
        <Orb className="size-12 shrink-0" />
        <div>
          <p className="font-medium">
            {isLost
              ? "I can't find your codebases."
              : "Give me some code, and I draw you how it works."}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {isLost
              ? "They are safe where they were. I only need the way there."
              : "I only read it. Nothing you add is ever run."}
          </p>
        </div>
      </div>
      <ol className="divide-y">
        <Step
          number={1}
          done={false}
          title={
            isLost ? "Connect your database again" : "A database for your code"
          }
          about={about}
          action={
            <Button
              asChild
              size="sm"
              variant={place.kind === "choose" ? "outline" : "default"}
            >
              <Link href={newDatabaseFrom(CODEBASES_PAGE)}>
                {place.kind === "choose" ? "Connect another" : "Paste its URL"}
              </Link>
            </Button>
          }
        >
          {databases.length > 0 && (
            <div className="space-y-2">
              {isLost && (
                <p className="text-sm text-muted-foreground">
                  Or go on with another one. Your code is not in there.
                </p>
              )}
              <DatabaseList databases={databases} />
            </div>
          )}
          {place.kind !== "choose" && (
            <HowTo
              label={
                isLost ? "Show me where to find it" : "Show me how to make one"
              }
            >
              <DatabaseSteps />
            </HowTo>
          )}
        </Step>
        <Step
          number={2}
          done={hasAi}
          title="An AI that explains it"
          about={
            hasAi
              ? "Pika has an AI to think with."
              : ai.kind === "unused"
                ? `You have a ${ai.name} key already. Pika can explain your code with it.`
                : "The diagrams work without one. With it, I explain each part and answer your questions. Google's Gemini has a free tier, and you don't need a card."
          }
          action={
            ai.kind !== "loading" && (
              <ConnectAi ai={ai} variant="outline" href={NEW_AI} />
            )
          }
        >
          {ai.kind === "none" && (
            <HowTo label="Show me how to get a key">
              <GuideSteps guide={GUIDES.ai} whole className="max-w-xl" />
            </HowTo>
          )}
        </Step>
      </ol>
    </section>
  )
}
