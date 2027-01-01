"use client"

import Link from "next/link"
import { useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { PickDatabase } from "@/features/databases/components/pick-database"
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
import { MONEY_PAGE } from "../options"
import type { MoneyOverview } from "../server/home"

/** Where the URL of a database is pasted, to come back here afterwards. */
export const NEW_DATABASE = newDatabaseFrom(MONEY_PAGE)
/** Where a key for an AI is added, to come back to the chat afterwards. */
export const NEW_AI = "/credentials/new?type=GEMINI&for=money"

/** What is needed before the first payment: a database of the person's own, and an AI to chat with. */
export function GetReady({
  overview: { place, databases },
  ai,
}: {
  overview: MoneyOverview
  ai: AiState
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const hasAi = ai.kind === "ready" || ai.kind === "resting"
  const isLost = place.kind === "lost"
  const about = {
    none: "Your payments, their screenshots and our chat are kept in a database of your own, so nobody else has them. Paste its connection URL. A free one takes about two minutes to make.",
    choose:
      "You have more than one database connected. Which one should your payments go in?",
    lost: `The database with your payments (${place.kind === "lost" ? place.address : ""}) is not connected any more. Paste its connection URL again, and everything is back.`,
    ready: "",
  }[place.kind]
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center gap-4 border-b p-4 sm:p-5">
        <Orb className="size-12 shrink-0" />
        <div>
          <p className="font-medium">
            {isLost
              ? "I can't find your payments."
              : "Send me the screenshot, and I remember what you paid."}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {isLost
              ? "They are safe where they were. I only need the way there."
              : "The dentist, the rent, a loan: each has its own history, with dates, transaction IDs and what is left."}
          </p>
        </div>
      </div>
      <ol className="divide-y">
        <Step
          number={1}
          done={false}
          title={
            isLost
              ? "Connect your database again"
              : "A database for your payments"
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
              {isLost && (
                <p className="text-sm text-muted-foreground">
                  Or go on with another one. Your payments are not in there.
                </p>
              )}
              <PickDatabase
                databases={databases}
                use={changeDatabase}
                onUsed={() =>
                  queryClient.invalidateQueries(
                    trpc.money.overview.pathFilter()
                  )
                }
              />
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
          title="An AI that can read screenshots"
          about={
            hasAi
              ? "Pika has an AI to think with."
              : ai.kind === "unused"
                ? `You have a ${ai.name} key already. Pika can use it here.`
                : "Writing payments down yourself works without one. With it, you chat with Pika and send screenshots and voice messages. Google's Gemini has a free tier, and you don't need a card."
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
