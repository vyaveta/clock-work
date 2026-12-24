"use client"

import { useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckIcon, PlusIcon, SearchIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { addWord, findWords } from "../client/api"
import { isLatin, type Language } from "../lib/catalog"
import type { Word } from "../types"
import { SayWord, soundOf, WordText } from "./foreign"

const LATIN = /^[\p{Script=Latin}\p{M}\p{P}\s]+$/u

/** Finds a word by how it is written, how it sounds or what it means, and adds it to someone's words. */
export function AddWord({
  language,
  start = "",
  pressed = false,
  onClose,
  onAdded,
}: {
  language: Language
  /** What to look for at once. */
  start?: string
  /** That was a word of a text, so it is in the language, and not in English. */
  pressed?: boolean
  onClose: () => void
  onAdded: () => void
}) {
  const [query, setQuery] = useState(start)
  const [asked, setAsked] = useState(start.trim())
  const [meaning, setMeaning] = useState("")
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set())
  const queryClient = useQueryClient()
  const known = ["language-find", language.id]
  const written = pressed && asked === start.trim()
  const find = useQuery({
    queryKey: [...known, asked, written],
    queryFn: () => findWords(language.id, asked, written),
    enabled: asked !== "",
    retry: false,
  })
  const add = useMutation({
    mutationFn: (word: { text: string; meaning: string }) =>
      addWord({ language: language.id, ...word }),
    onSuccess: (word: Word) => {
      setAdded((before) => new Set([...before, word.text]))
      // Another time, it is found as one of theirs.
      void queryClient.invalidateQueries({
        queryKey: known,
        refetchType: "none",
      })
      onAdded()
      toast.success(`${word.text} is next among your new words.`)
    },
    onError: (error) => toast.error(error.message),
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const text = query.trim()
    if (!text) return
    if (text === asked) void find.refetch()
    setAsked(text)
    setMeaning("")
  }
  const words = find.data?.words ?? []
  const exact = words.some(({ word }) =>
    [word.text, word.other].some(
      (text) => text?.toLowerCase() === asked.toLowerCase()
    )
  )
  // "window" can't be a Chinese word.
  const possible = isLatin(language) || !LATIN.test(asked)

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{pressed ? "Look up a word" : "Add a word"}</DialogTitle>
          <DialogDescription>
            Type it in {language.name} or in English. A word you add comes first
            among your new words.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex gap-2">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={60}
            autoFocus={!start}
            autoComplete="off"
            aria-label="The word"
            placeholder={PLACEHOLDER[language.id] ?? "e.g. window"}
          />
          <Button type="submit" disabled={!query.trim() || find.isFetching}>
            {find.isFetching ? <Spinner /> : <SearchIcon />}
            Find
          </Button>
        </form>

        {find.isError && !find.isFetching && (
          <p role="alert" className="text-sm text-destructive">
            {find.error.message}
          </p>
        )}
        {find.isSuccess && (
          <div className="-mx-4 min-h-0 flex-1 space-y-4 overflow-y-auto px-4">
            {words.length > 0 && (
              <ul className="divide-y rounded-xl border">
                {words.map(({ word, standing }) => {
                  const mine = standing !== null || added.has(word.text)
                  const sound = soundOf(word, language)
                  return (
                    <li
                      key={word.text}
                      className="flex items-center gap-2 px-2 py-2"
                    >
                      <SayWord card={{ word }} language={language} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate">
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
                        </p>
                        <p className="line-clamp-2 text-sm text-muted-foreground">
                          {word.meanings.join(" · ")}
                        </p>
                      </div>
                      {mine ? (
                        <span className="flex shrink-0 items-center gap-1 px-2 text-xs text-muted-foreground">
                          <CheckIcon className="size-3.5" />
                          Yours
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={add.isPending}
                          onClick={() =>
                            add.mutate({ text: word.text, meaning: "" })
                          }
                        >
                          <PlusIcon />
                          Add
                        </Button>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            {find.data.trouble && (
              <p className="text-sm text-muted-foreground">
                The dictionary isn&apos;t answering right now, so there may be
                more.
              </p>
            )}
            {!words.length && !possible && !find.data.trouble && (
              <p className="text-sm text-muted-foreground">
                We couldn&apos;t find “{asked}”. Try it in {language.name}, or
                another word for it.
              </p>
            )}
            {possible && !exact && !added.has(asked) && (
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  if (meaning.trim())
                    add.mutate({ text: asked, meaning: meaning.trim() })
                }}
                className="space-y-2 rounded-xl border border-dashed p-3"
              >
                <Label htmlFor="own-meaning">
                  {words.length
                    ? `Not among these? Add “${asked}” yourself`
                    : `We don't know “${asked}”. What does it mean?`}
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="own-meaning"
                    value={meaning}
                    onChange={(event) => setMeaning(event.target.value)}
                    maxLength={120}
                    placeholder="What it means in English"
                  />
                  <Button
                    type="submit"
                    variant="outline"
                    disabled={!meaning.trim() || add.isPending}
                  >
                    Add
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

const PLACEHOLDER: Record<string, string> = {
  zh: "窗户, chuanghu or window",
  "zh-Hant": "窗戶, chuanghu or window",
  ja: "窓, まど, mado or window",
}
