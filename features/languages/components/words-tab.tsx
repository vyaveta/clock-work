"use client"

import { useDeferredValue, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { daysBetween } from "@/features/learning/lib/dates"
import { cn } from "@/lib/utils"
import { useTRPC } from "@/trpc/client"
import { standingOf, type Standing } from "../lib/cards"
import type { Language } from "../lib/catalog"
import type { Card } from "../types"
import { AddWord } from "./add-word"
import { SayWord, soundOf, WordText } from "./foreign"
import { WordSheet } from "./word-sheet"

export const STANDINGS: Record<Standing, string> = {
  new: "New",
  learning: "Learning",
  known: "Known",
}

/** As many as the server sends at once. */
const PAGE = 50

function back({ review }: Card, today: string) {
  if (!review || !today) return ""
  const days = daysBetween(today, review.due)
  return days <= 0 ? "Due now" : days === 1 ? "Tomorrow" : `In ${days} days`
}

/** Every word someone has in the language, to look through, add to and take away from. */
export function WordsTab({
  language,
  today,
  onChanged,
}: {
  language: Language
  today: string
  onChanged: () => void
}) {
  const trpc = useTRPC()
  const [query, setQuery] = useState("")
  const [standing, setStanding] = useState<Standing | "">("")
  const [page, setPage] = useState(0)
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<Card | null>(null)
  const wanted = useDeferredValue(query)
  const { data, isError, refetch, isPlaceholderData } = useQuery({
    ...trpc.languages.words.queryOptions({
      language: language.id,
      query: wanted,
      standing: standing || null,
      page,
    }),
    placeholderData: keepPreviousData,
  })
  const pages = Math.ceil((data?.count ?? 0) / PAGE)
  const changed = () => {
    void refetch()
    onChanged()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setPage(0)
          }}
          maxLength={60}
          placeholder="Search your words"
          aria-label="Search your words"
          className="min-w-0 flex-1 basis-52 sm:max-w-xs"
        />
        <NativeSelect
          value={standing}
          onChange={(event) => {
            setStanding(event.target.value as Standing | "")
            setPage(0)
          }}
          aria-label="Which words to show"
        >
          <NativeSelectOption value="">All words</NativeSelectOption>
          {Object.entries(STANDINGS).map(([value, label]) => (
            <NativeSelectOption key={value} value={value}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button className="ml-auto" onClick={() => setAdding(true)}>
          <PlusIcon />
          Add a word
        </Button>
      </div>

      {isError ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center">
          <p className="text-sm">Your words could not be loaded.</p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      ) : !data ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : data.cards.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center">
          <p className="text-sm text-muted-foreground">
            {query || standing
              ? "No words like that among yours."
              : "Your words appear here once you start studying. You can also add your own."}
          </p>
          {query && (
            <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
              Look for “{query}”
            </Button>
          )}
        </div>
      ) : (
        <ul
          className={cn(
            "divide-y rounded-xl border bg-card",
            isPlaceholderData && "opacity-60"
          )}
        >
          {data.cards.map((card) => {
            const { word } = card
            const sound = soundOf(word, language)
            return (
              <li
                key={word.text}
                className="relative flex items-center gap-2 px-3 py-2 transition-colors hover:bg-muted/50"
              >
                <SayWord
                  card={card}
                  language={language}
                  className="relative z-10"
                />
                <div className="grid min-w-0 flex-1 items-center gap-x-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                  <button
                    type="button"
                    onClick={() => setOpen(card)}
                    className="min-w-0 truncate text-left outline-none after:absolute after:inset-0 focus-visible:after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
                  >
                    <WordText
                      word={word}
                      language={language}
                      className="text-lg leading-relaxed"
                    />
                    {sound && (
                      <span className="ml-2 text-sm text-muted-foreground">
                        {sound}
                      </span>
                    )}
                  </button>
                  <span className="truncate text-sm text-muted-foreground">
                    {word.meanings.join(" · ")}
                  </span>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <Badge
                    variant={
                      standingOf(card) === "known" ? "secondary" : "outline"
                    }
                  >
                    {STANDINGS[standingOf(card)]}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {back(card, today)}
                  </span>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>
            {data!.count} words, page {page + 1} of {pages}
          </span>
          <span className="flex gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Previous page"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeftIcon />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Next page"
              disabled={page + 1 >= pages}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRightIcon />
            </Button>
          </span>
        </div>
      )}

      {adding && (
        <AddWord
          language={language}
          start={data?.count === 0 ? query : ""}
          onClose={() => setAdding(false)}
          onAdded={changed}
        />
      )}
      {open && (
        <WordSheet
          key={open.word.text}
          card={open}
          language={language}
          today={today}
          onClose={() => setOpen(null)}
          onChanged={changed}
        />
      )}
    </div>
  )
}
