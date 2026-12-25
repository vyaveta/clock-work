"use client"

import { useState, type ReactNode } from "react"
import Link from "next/link"
import { CheckIcon, ChevronDownIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { GuideSteps } from "@/features/pika/components/guide"
import { Orb } from "@/features/pika/components/orb"
import {
  usableLinks,
  type PikaSetup,
} from "@/features/pika/hooks/use-pika-setup"
import { arrange, inUse } from "@/features/pika/lib/arrange"
import { FILES_PAGE, GUIDES, newDatabaseFrom } from "@/features/pika/lib/guides"
import { serviceFor } from "@/features/pika/services"
import { cn } from "@/lib/utils"

/** Whether an AI can explain files: one can now, all are resting, there is a key Pika doesn't use yet, or none. */
export function aiStateOf(setup: PikaSetup) {
  if (setup.loading) return { kind: "loading" as const }
  const { settings, keys } = setup
  if (usableLinks(setup, "think").length) return { kind: "ready" as const }
  const used = inUse(settings.think).filter(({ service }) =>
    keys.some(({ type }) => type === serviceFor("think", service)?.credential)
  )
  if (used.length) return { kind: "resting" as const }
  const better = arrange("think", settings.think, keys)
  const [first] = inUse(better).filter(({ service }) =>
    keys.some(({ type }) => type === serviceFor("think", service)?.credential)
  )
  if (!first) return { kind: "none" as const }
  return {
    kind: "unused" as const,
    name: serviceFor("think", first.service)!.name,
    use: () => setup.save({ think: better }),
  }
}
export type AiState = ReturnType<typeof aiStateOf>

/** Where a key for an AI is added, to come back to the files afterwards. */
export const NEW_AI = "/credentials/new?type=GEMINI&for=files"

/** Connects an AI in as few presses as it takes: one when there is a key already. */
export function ConnectAi({
  ai,
  variant = "default",
  href = NEW_AI,
}: {
  ai: AiState
  variant?: "default" | "outline"
  /** Where a key is added. */
  href?: string
}) {
  if (ai.kind === "unused")
    return (
      <Button
        size="sm"
        variant={variant}
        onClick={() => {
          ai.use()
          toast.success(`Pika uses ${ai.name} now.`)
        }}
      >
        Use my {ai.name} key
      </Button>
    )
  return (
    <Button asChild size="sm" variant={variant}>
      <Link href={href}>Connect Gemini</Link>
    </Button>
  )
}

export function HowTo({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex items-center gap-1 text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
        {label}
        <ChevronDownIcon
          className={cn("size-4 transition-transform", open && "rotate-180")}
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-3">{children}</CollapsibleContent>
    </Collapsible>
  )
}

/** One of the things a page needs before it can start. */
export function Step({
  number,
  done,
  title,
  about,
  action,
  children,
}: {
  number: number
  done: boolean
  title: string
  about: string
  action: ReactNode
  children?: ReactNode
}) {
  return (
    <li className="flex gap-3 p-4 sm:p-5">
      <span
        aria-hidden
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
          done && "border-primary bg-primary text-primary-foreground"
        )}
      >
        {done ? <CheckIcon className="size-3.5" /> : number}
      </span>
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-72">
            <h2 className="text-sm font-medium">
              {title}
              {done && <span className="sr-only"> (done)</span>}
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{about}</p>
          </div>
          {!done && action}
        </div>
        {!done && children}
      </div>
    </li>
  )
}

/** Making a database, step by step, at whichever of the two services the person likes. */
export function DatabaseSteps() {
  const [way, setWay] = useState<"neon" | "supabase">("neon")
  return (
    <div className="max-w-xl space-y-3">
      <Tabs
        value={way}
        onValueChange={(next) => setWay(next === "neon" ? "neon" : "supabase")}
      >
        <TabsList aria-label="Where to make it">
          <TabsTrigger value="neon">Neon</TabsTrigger>
          <TabsTrigger value="supabase">Supabase</TabsTrigger>
        </TabsList>
      </Tabs>
      <GuideSteps guide={GUIDES[way]} whole />
    </div>
  )
}

/** What is needed before the first file, and how to get it. Shown until there is a place for files. */
export function GetReady({
  hasDatabase,
  ai,
}: {
  hasDatabase: boolean
  ai: AiState
}) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center gap-4 border-b p-4 sm:p-5">
        <Orb className="size-12 shrink-0" />
        <div>
          <p className="font-medium">
            Give me a PDF or a Word file, and I explain it to you.
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Then ask me anything about it, by typing or by talking. Two things
            first, and both are free.
          </p>
        </div>
      </div>
      <ol className="divide-y">
        <Step
          number={1}
          done={hasDatabase}
          title="A place for your files"
          about={
            hasDatabase
              ? "Your database is connected."
              : "Their text is kept in a database of your own, so it stays yours. Making one takes about two minutes."
          }
          action={
            <Button asChild size="sm">
              <Link href={newDatabaseFrom(FILES_PAGE)}>Paste its URL</Link>
            </Button>
          }
        >
          <HowTo label="Show me how to make one">
            <DatabaseSteps />
          </HowTo>
        </Step>
        <Step
          number={2}
          done={ai.kind === "ready" || ai.kind === "resting"}
          title="An AI that explains them"
          about={
            ai.kind === "ready" || ai.kind === "resting"
              ? "Pika has an AI to think with."
              : ai.kind === "unused"
                ? `You have a ${ai.name} key already. Pika can explain your files with it.`
                : "Google's Gemini has a free tier, and you don't need a card."
          }
          action={ai.kind !== "loading" && <ConnectAi ai={ai} />}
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
