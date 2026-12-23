"use client"

import Link from "next/link"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"
import {
  AudioLinesIcon,
  CheckIcon,
  KeyRoundIcon,
  SparklesIcon,
  TerminalIcon,
  type LucideIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { hurdleOf } from "../../client/hurdle"
import type { PikaSetup } from "../../hooks/use-pika-setup"
import { arrange, inUse, turnOn } from "../../lib/arrange"
import { chainFor, linkFor } from "../../lib/chain"
import { modeOf, type Mode } from "../../settings"
import { keyHref } from "./service-list"

const MODES: {
  id: Mode
  title: string
  icon: LucideIcon
  about: string
  cost: string
}[] = [
  {
    id: "basic",
    title: "Built in",
    icon: TerminalIcon,
    about:
      "Knows how to open, search, create, add, run and play things, said in many ways.",
    cost: "No AI and no key. Always free.",
  },
  {
    id: "smart",
    title: "With your AI",
    icon: SparklesIcon,
    about:
      "The same, and anything else you say goes to an AI: whole workflows, questions, other languages.",
    cost: "Uses your own key. Most have a free tier.",
  },
  {
    id: "live",
    title: "Live conversation",
    icon: AudioLinesIcon,
    about:
      "Talk as you would with a person, and interrupt it. When it runs out, Pika carries on as before.",
    cost: "Uses your own Gemini key, on its free tier.",
  },
]

/** How much of Pika to use. Each one builds on the one before it, and falls back to it. */
export function ModePicker({ setup }: { setup: PikaSetup }) {
  const { settings, keys, statuses, save } = setup
  const mode = modeOf(settings)

  const choose = (next: Mode) => {
    const live = { ...settings.live, on: next === "live" }
    if (next === "basic")
      return save({
        live,
        think: settings.think.map((slot) => ({ ...slot, on: false })),
      })
    const known = arrange("think", settings.think, keys)
    save({
      live,
      think: inUse(known).length
        ? inUse(settings.think).length
          ? settings.think
          : known
        : // Nothing to run on yet: these two are quick to get, and the list says that they need a key.
          turnOn("think", turnOn("think", settings.think, "gemini"), "groq"),
    })
  }

  // What was picked can't work yet for want of a key.
  const lacks =
    mode === "live"
      ? linkFor("live", settings.live, { keys, statuses })?.problem?.kind ===
        "no key"
      : mode === "smart" &&
        chainFor("think", settings.think, { keys, statuses }).every(
          (link) => hurdleOf("think", link, settings.language)?.kind === "key"
        )

  return (
    <div className="space-y-3">
      <RadioGroupPrimitive.Root
        value={mode}
        onValueChange={(value) => choose(value as Mode)}
        aria-label="How Pika works"
        className="grid gap-3 md:grid-cols-3"
      >
        {MODES.map(({ id, title, icon: Icon, about, cost }) => (
          <RadioGroupPrimitive.Item
            key={id}
            value={id}
            className="group/mode relative flex flex-col rounded-xl border bg-card p-4 text-left transition-colors outline-none hover:border-foreground/25 focus-visible:ring-3 focus-visible:ring-ring/50 data-[state=checked]:border-primary data-[state=checked]:ring-1 data-[state=checked]:ring-primary"
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <Icon className="size-4 text-primary" />
              {title}
            </span>
            <span className="mt-1.5 text-sm text-muted-foreground">
              {about}
            </span>
            <span className="mt-auto pt-3 text-xs text-muted-foreground">
              {cost}
            </span>
            <span className="absolute top-3 right-3 hidden size-5 items-center justify-center rounded-full bg-primary text-primary-foreground group-data-[state=checked]/mode:flex">
              <CheckIcon className="size-3" />
            </span>
          </RadioGroupPrimitive.Item>
        ))}
      </RadioGroupPrimitive.Root>
      {lacks && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm"
        >
          <p className="min-w-0 flex-1 basis-64">
            {mode === "live"
              ? "One step left: a Gemini key. Until then, Pika works with what is built in."
              : "One step left: a key for the AI. Until then, Pika works with what is built in."}
          </p>
          <Button asChild size="sm">
            <Link
              href={keyHref(
                "GEMINI",
                mode === "live" ? "live" : "think",
                "gemini"
              )}
            >
              <KeyRoundIcon />
              Add a Gemini key
            </Link>
          </Button>
          {mode === "smart" && (
            <Button asChild size="sm" variant="outline">
              <Link href={keyHref("GROQ", "think", "groq")}>
                Add a Groq key
              </Link>
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
