"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import { WhenOpen } from "@/features/sidebar/components/sidebar-context"
import { CheckIcon, ExternalLinkIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { openPanel } from "@/features/pika/client/panel"
import { cn } from "@/lib/utils"
import { getExtras, gradeWord, removeWord } from "../client/api"
import { standingOf } from "../lib/cards"
import type { Language } from "../lib/catalog"
import type { Card } from "../types"
import {
  bigSize,
  Examples,
  SayWord,
  soundOf,
  WordFacts,
  WordText,
} from "./foreign"
import { MuteNote } from "./mute-note"

/** Everything about one word. */
export function WordSheet({
  card,
  language,
  today,
  onClose,
  onChanged,
}: {
  card: Card
  language: Language
  today: string
  onClose: () => void
  onChanged: () => void
}) {
  const { word } = card
  const extras = useQuery({
    queryKey: ["language-extras", language.id, word.text],
    queryFn: async () =>
      (await getExtras(language.id, [word.text]))[word.text] ?? null,
    staleTime: Infinity,
    retry: 1,
  })
  const done = {
    onSuccess: () => {
      onChanged()
      onClose()
    },
    onError: (error: Error) => toast.error(error.message),
  }
  const know = useMutation({
    mutationFn: () =>
      gradeWord({
        language: language.id,
        text: word.text,
        answer: "already",
        today,
        minutes: 0,
      }),
    ...done,
  })
  const remove = useMutation({
    mutationFn: () => removeWord(language.id, word.text),
    ...done,
  })
  const busy = know.isPending || remove.isPending
  const sound = soundOf(word, language)
  const recording = extras.data?.recording

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="gap-2 border-b pr-12 pb-5">
          <SheetTitle className="flex flex-wrap items-center gap-2 font-normal">
            <WordText
              word={word}
              language={language}
              className={cn(
                "leading-normal font-medium break-words",
                bigSize(word.text)
              )}
            />
            <SayWord
              card={{ word, recording }}
              language={language}
              size="icon"
            />
          </SheetTitle>
          {sound && <p className="text-muted-foreground">{sound}</p>}
          <SheetDescription className="text-base text-foreground">
            {word.meanings.join(" · ")}
          </SheetDescription>
          <WordFacts word={word} language={language} />
          <MuteNote language={language} />
        </SheetHeader>

        <section className="space-y-3 p-4">
          <h3 className="text-sm font-medium">Examples</h3>
          {extras.isPending ? (
            <div className="space-y-3" aria-label="Looking for examples">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : extras.data?.sentences?.length ? (
            <Examples
              sentences={extras.data.sentences}
              word={word}
              language={language}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              {extras.data?.sentences
                ? "Nobody has written an example with this word yet."
                : "The examples can't be loaded right now."}
            </p>
          )}
        </section>

        <div className="mt-auto space-y-4 border-t p-4">
          <div className="flex flex-wrap gap-2">
            {standingOf(card) !== "known" && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy || !today}
                onClick={() => know.mutate()}
              >
                {know.isPending ? <Spinner /> : <CheckIcon />}I know it already
              </Button>
            )}
            <WhenOpen page="/pika">
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  openPanel(
                    `How do I use “${word.text}” (${word.meanings[0]}) in ${language.name}?`
                  )
                }
              >
                Ask Pika
              </Button>
            </WhenOpen>
            <Button
              variant="destructive"
              size="sm"
              disabled={busy}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? <Spinner /> : <Trash2Icon />}
              Remove
            </Button>
          </div>
          <p className="space-x-3 text-xs text-muted-foreground">
            {word.source && (
              <a
                href={word.source}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 hover:underline"
              >
                Wiktionary
                <ExternalLinkIcon className="size-3" />
              </a>
            )}
            {recording && (
              <span>
                Said by{" "}
                <a
                  href={recording.page}
                  target="_blank"
                  rel="noreferrer"
                  className="underline-offset-2 hover:underline"
                >
                  {recording.by}
                </a>
                ,{" "}
                <a
                  href={recording.licenseUrl || recording.page}
                  target="_blank"
                  rel="noreferrer"
                  className="underline-offset-2 hover:underline"
                >
                  {recording.license}
                </a>
              </span>
            )}
          </p>
        </div>
      </SheetContent>
    </Sheet>
  )
}
