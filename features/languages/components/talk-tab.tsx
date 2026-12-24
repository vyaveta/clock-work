"use client"

import { useState } from "react"
import Link from "next/link"
import {
  BedDoubleIcon,
  CalendarHeartIcon,
  MapPinnedIcon,
  MessagesSquareIcon,
  ShirtIcon,
  StethoscopeIcon,
  TrainFrontIcon,
  UtensilsIcon,
  type LucideIcon,
} from "lucide-react"
import {
  aiStateOf,
  ConnectAi,
  HowTo,
} from "@/features/documents/components/get-ready"
import { GuideSteps } from "@/features/pika/components/guide"
import { Orb } from "@/features/pika/components/orb"
import { useNewKey } from "@/features/pika/hooks/use-new-key"
import { usePikaSetup } from "@/features/pika/hooks/use-pika-setup"
import { GUIDES } from "@/features/pika/lib/guides"
import type { Language } from "../lib/catalog"
import { talkPage } from "../lib/pages"
import { SCENES, type Scene } from "../lib/scenes"
import type { CourseSummary } from "../types"
import { Choice } from "./choice"
import { ConversationView } from "./conversation"

const ICONS: Record<string, LucideIcon> = {
  meet: TrainFrontIcon,
  food: UtensilsIcon,
  way: MapPinnedIcon,
  shop: ShirtIcon,
  hotel: BedDoubleIcon,
  plans: CalendarHeartIcon,
  doctor: StethoscopeIcon,
}

/** Conversations with Pika in the language: a few scenes to play, or just talking. */
export function TalkTab({
  course,
  language,
  today,
  active,
  onChanged,
}: {
  course: CourseSummary
  language: Language
  today: string
  active: boolean
  onChanged: () => void
}) {
  const setup = usePikaSetup()
  useNewKey(setup, talkPage(language.id))
  const ai = aiStateOf(setup)
  const [scene, setScene] = useState<Scene | null>(null)

  if (scene)
    return (
      <ConversationView
        scene={scene}
        course={course}
        language={language}
        today={today}
        active={active}
        onClose={() => setScene(null)}
        onChanged={onChanged}
      />
    )

  const missing = ai.kind === "none" || ai.kind === "unused"
  return (
    <div className="space-y-4">
      {missing && (
        <section className="flex gap-4 rounded-xl border bg-card p-4 sm:p-5">
          <Orb className="size-12 shrink-0" />
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 basis-72">
                <h2 className="font-medium">Talk with me in {language.name}</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {ai.kind === "unused"
                    ? `I need an AI for that, and you have a ${ai.name} key already.`
                    : "I need an AI for that. Google's Gemini has a free tier, and you don't need a card."}
                </p>
              </div>
              <ConnectAi
                ai={ai}
                href={`/credentials/new?type=GEMINI&for=language:${language.id}`}
              />
            </div>
            {ai.kind === "none" && (
              <HowTo label="Show me how to get a key">
                <GuideSteps guide={GUIDES.ai} whole className="max-w-xl" />
              </HowTo>
            )}
          </div>
        </section>
      )}
      {ai.kind === "resting" && (
        <p className="text-sm text-muted-foreground">
          The AI I use has run out for now.{" "}
          <Link
            href="/pika"
            className="font-medium text-primary hover:underline"
          >
            See when it is back, or add another
          </Link>
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SCENES.map((one) => (
          <Choice
            key={one.id}
            name={one.name}
            about={one.about}
            icon={ICONS[one.id] ?? MessagesSquareIcon}
            disabled={missing || !today}
            onChoose={() => setScene(one)}
          />
        ))}
      </div>
      {!missing && (
        <p className="text-xs text-muted-foreground">
          What you say goes to the AI you connected. The conversation is gone
          when you leave this page.
        </p>
      )}
    </div>
  )
}
