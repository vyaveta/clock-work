"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation } from "@tanstack/react-query"
import { ArrowLeftIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { addLanguage } from "../client/api"
import {
  findLanguages,
  LANGUAGES,
  languageOf,
  levelsOf,
  POPULAR,
  type Language,
} from "../lib/catalog"
import { languagePage } from "../lib/pages"
import { LevelPicker, PerDayPicker } from "./level-picker"

/** What to expect of a language that has less to learn from. */
const DEPTH: Record<Language["depth"], string> = {
  3: "",
  2: "It has a dictionary and some examples, but not for every word.",
  1: "There is only a little to learn from for free: the first words, and a few examples.",
}

function LanguageButton({
  language,
  mine,
  onPick,
}: {
  language: Language
  mine: boolean
  onPick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      className="flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors outline-none hover:border-primary/60 hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="text-sm font-medium">{language.name}</span>
      <span className="text-xs text-muted-foreground">
        {mine ? "You learn it already" : language.own}
      </span>
    </button>
  )
}

/** "Which language do you want to learn?": any of them, a level, and how much a day. */
export function AddLanguage({
  learning,
  start,
  today,
  onAdded,
  onCancel,
}: {
  /** The languages they learn already. */
  learning: string[]
  /** One a link asks for. */
  start?: string
  today: string
  onAdded: () => void
  onCancel?: () => void
}) {
  const router = useRouter()
  const [query, setQuery] = useState("")
  const [picked, setPicked] = useState<Language | null>(
    () => languageOf(start ?? "") ?? null
  )
  const [level, setLevel] = useState("")
  const [perDay, setPerDay] = useState(10)
  const add = useMutation({
    mutationFn: (language: Language) =>
      addLanguage({
        language: language.id,
        level: level || levelsOf(language)[0].id,
        perDay,
        today,
      }),
    onSuccess: (_, language) => {
      onAdded()
      router.push(languagePage(language.id))
    },
    onError: (error) =>
      toast.error("Could not add the language", { description: error.message }),
  })

  const pick = (language: Language) => {
    if (learning.includes(language.id))
      return router.push(languagePage(language.id))
    setPicked(language)
    setLevel("")
  }

  if (picked)
    return (
      <section className="space-y-5 rounded-xl border bg-card p-5">
        <div className="flex items-start gap-3">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setPicked(null)}
            aria-label="Choose another language"
            title="Choose another language"
          >
            <ArrowLeftIcon />
          </Button>
          <div>
            <h2 className="text-base font-semibold">
              {picked.name}{" "}
              <span
                lang={picked.speech}
                className="font-normal text-muted-foreground"
              >
                {picked.own}
              </span>
            </h2>
            {DEPTH[picked.depth] && (
              <p className="mt-1 text-sm text-muted-foreground">
                {DEPTH[picked.depth]}
              </p>
            )}
          </div>
        </div>
        <LevelPicker
          language={picked}
          value={level || levelsOf(picked)[0].id}
          onChange={setLevel}
        />
        <PerDayPicker value={perDay} onChange={setPerDay} />
        <div className="flex justify-end gap-2">
          {onCancel && (
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button
            onClick={() => add.mutate(picked)}
            disabled={!today || add.isPending}
          >
            {add.isPending && <Spinner />}
            Start learning
          </Button>
        </div>
      </section>
    )

  const found = query.trim() ? findLanguages(query) : POPULAR
  return (
    <section className="space-y-4 rounded-xl border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">
            Which language do you want to learn?
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {LANGUAGES.length} to choose from, all free.
          </p>
        </div>
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      <Input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search for a language"
        aria-label="Search for a language"
        autoComplete="off"
        className="h-11 text-base"
      />
      {found.length ? (
        <div
          data-pika="free"
          className="grid [grid-template-columns:repeat(auto-fill,minmax(10rem,1fr))] gap-2"
        >
          {found.slice(0, 24).map((language) => (
            <LanguageButton
              key={language.id}
              language={language}
              mine={learning.includes(language.id)}
              onPick={() => pick(language)}
            />
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          We don&apos;t have “{query.trim()}”. Try its name in English.
        </p>
      )}
    </section>
  )
}
