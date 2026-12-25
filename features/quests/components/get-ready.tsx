"use client"

import Link from "next/link"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { DatabaseIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import {
  ConnectAi,
  DatabaseSteps,
  HowTo,
  Step,
  type AiState,
} from "@/features/documents/components/get-ready"
import { GuideSteps } from "@/features/pika/components/guide"
import { Orb } from "@/features/pika/components/orb"
import { GUIDES, newDatabaseFrom } from "@/features/pika/lib/guides"
import { useTRPC } from "@/trpc/client"
import { changeDatabase } from "../client/api"
import { QUESTS_PAGE } from "../options"
import type { QuestsOverview } from "../server/overview"
import { NEW_AI } from "./talk-tab"

/** Where the URL of a database is pasted, to come back to the quests afterwards. */
export const NEW_DATABASE = newDatabaseFrom(QUESTS_PAGE)

/** The databases someone has connected, to pick the one for their quests. */
export function DatabaseList({
  databases,
}: {
  databases: QuestsOverview["databases"]
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const use = useMutation({
    mutationFn: (id: string) => changeDatabase(id, false),
    onSuccess: () =>
      queryClient.invalidateQueries(trpc.quests.overview.pathFilter()),
    onError: (error) =>
      toast.error("That database couldn't be used", {
        description: error.message,
      }),
  })
  return (
    <ul className="divide-y rounded-lg border">
      {databases.map(({ id, name, address }) => (
        <li key={id} className="flex items-center gap-3 px-3 py-2">
          <DatabaseIcon
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate font-medium">{name}</p>
            <p className="truncate text-xs text-muted-foreground">{address}</p>
          </div>
          <Button
            size="sm"
            variant="outline"
            aria-label={`Use this one: ${name}`}
            disabled={use.isPending}
            onClick={() => use.mutate(id)}
          >
            {use.isPending && use.variables === id && <Spinner />}
            Use this one
          </Button>
        </li>
      ))}
    </ul>
  )
}

/** What is needed before the first quest: a database of the person's own, and an AI if they want to talk. */
export function GetReady({
  overview: { place, databases },
  ai,
}: {
  overview: QuestsOverview
  ai: AiState
}) {
  const hasAi = ai.kind === "ready" || ai.kind === "resting"
  const about = {
    none: "Your quests and what you tell me are kept in a database of your own, so your life stays yours. Paste its connection URL. A free one takes about two minutes to make.",
    choose:
      "You have more than one database connected. Which one should your quests go in?",
    lost: `The database with your quests (${place.kind === "lost" ? place.address : ""}) is not connected any more. Paste its connection URL again, and everything is back.`,
    ready: "",
  }[place.kind]
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center gap-4 border-b p-4 sm:p-5">
        <Orb className="size-12 shrink-0" />
        <div>
          <p className="font-medium">
            {place.kind === "lost"
              ? "I can't find your quests."
              : "Tell me what is going on in your life, and we make quests out of it."}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {place.kind === "lost"
              ? "They are safe where they were. I only need the way there."
              : "A licence, college, applications, something new to learn: I split it into small steps with days, and remind you."}
          </p>
        </div>
      </div>
      <ol className="divide-y">
        <Step
          number={1}
          done={false}
          title={
            place.kind === "lost"
              ? "Connect your database again"
              : "A database for your quests"
          }
          about={about}
          action={
            <Button
              asChild
              size="sm"
              variant={place.kind === "choose" ? "outline" : "default"}
            >
              <Link href={NEW_DATABASE}>
                {place.kind === "choose" ? "Connect another" : "Paste its URL"}
              </Link>
            </Button>
          }
        >
          {databases.length > 0 && (
            <div className="space-y-2">
              {place.kind === "lost" && (
                <p className="text-sm text-muted-foreground">
                  Or go on with another one. Your quests are not in there.
                </p>
              )}
              <DatabaseList databases={databases} />
            </div>
          )}
          {place.kind !== "choose" && (
            <HowTo
              label={
                place.kind === "lost"
                  ? "Show me where to find it"
                  : "Show me how to make one"
              }
            >
              <DatabaseSteps />
            </HowTo>
          )}
        </Step>
        <Step
          number={2}
          done={hasAi}
          title="An AI to talk it through with, if you like"
          about={
            hasAi
              ? "Pika has an AI to think with."
              : ai.kind === "unused"
                ? `You have a ${ai.name} key already. Pika can plan with it.`
                : "Quests work without one. With it, you tell Pika what is going on and get a plan. Google's Gemini has a free tier, and you don't need a card."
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
