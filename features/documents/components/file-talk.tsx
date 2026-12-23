"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  ArrowLeftIcon,
  EllipsisVerticalIcon,
  RotateCcwIcon,
  SquarePenIcon,
  TrashIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { Orb } from "@/features/pika/components/orb"
import { usableLinks } from "@/features/pika/hooks/use-pika-setup"
import { FILES_PAGE } from "@/features/pika/lib/guides"
import { cn } from "@/lib/utils"
import { useTRPC } from "@/trpc/client"
import { clearConversation, embedMore, openConversation } from "../client/api"
import { keepEmbedding } from "../client/embedding"
import type { Line, Talk } from "../client/talk"
import { useTalk } from "../hooks/use-talk"
import { ALL_FILES, type Aim, type LearningFile } from "../types"
import { AskBox } from "./ask-box"
import { pagesText } from "./file-list"
import { aiStateOf, ConnectAi, type AiState } from "./get-ready"
import { Outline } from "./outline"
import { RemoveFile } from "./remove-file"
import { ThreadLine } from "./thread"

type OpenFile = LearningFile & { connected: boolean }
type Subject =
  | { kind: "file"; file: OpenFile }
  | { kind: "all"; files: { id: string; name: string; pages: number }[] }

const starters = (all: boolean): Record<Aim, string> => ({
  explain: all ? "Explain these files simply" : "Explain it to me simply",
  points: "What are the key points?",
  quiz: all ? "Quiz me on them" : "Quiz me on it",
})

/** What takes one press to ask. What was asked already is left out. */
function Starters({
  all,
  lines = [],
  talk,
  className,
}: {
  all: boolean
  lines?: Line[]
  talk: Talk
  className?: string
}) {
  const left = (Object.entries(starters(all)) as [Aim, string][]).filter(
    ([, label]) =>
      !lines.some(({ who, text }) => who === "you" && text === label)
  )
  return (
    <div className={cn("flex flex-wrap gap-2 empty:hidden", className)}>
      {left.map(([aim, label]) => (
        <Button
          key={aim}
          variant="outline"
          size="sm"
          onClick={() => void talk.ask(label, { aim })}
        >
          {label}
        </Button>
      ))}
    </div>
  )
}

/** The first thing shown, before anything was asked. */
function Beginning({
  all,
  ai,
  talk,
}: {
  all: boolean
  ai: AiState
  talk: Talk
}) {
  // Explaining takes an AI. Finding something doesn't.
  const onlyFinds = ai.kind === "none" || ai.kind === "unused"
  return (
    <div className="flex flex-col items-center gap-5 py-10 text-center">
      <Orb className="size-16" />
      <div className="space-y-1">
        <p className="text-lg font-medium">
          {all ? "I have read them all." : "I have read it."}
        </p>
        <p className="max-w-md text-sm text-balance text-muted-foreground">
          {onlyFinds
            ? "Ask me something, and I show you what it says about that. To explain it in my own words, I need an AI. Gemini has a free tier."
            : "Where shall we start? You can also just ask, or press the orb and talk."}
        </p>
      </div>
      {onlyFinds ? (
        <ConnectAi ai={ai} />
      ) : (
        <Starters all={all} talk={talk} className="justify-center" />
      )}
    </div>
  )
}

/** One on one with Pika about a file. Kept as a query, where the page header finds the file's name. */
export function OneFile({ file }: { file: OpenFile }) {
  const trpc = useTRPC()
  const { data } = useQuery(
    trpc.files.get.queryOptions(
      { id: file.id },
      { initialData: file, staleTime: Infinity }
    )
  )
  return <FileTalk subject={{ kind: "file", file: data ?? file }} />
}

/** One on one with Pika about a file, or about all of them. */
export function FileTalk({ subject }: { subject: Subject }) {
  const all = subject.kind === "all"
  const id = all ? ALL_FILES : subject.file.id
  const name = all ? "All your files" : subject.file.name
  const names = useMemo(
    () => (subject.kind === "all" ? subject.files : []).map(({ name }) => name),
    [subject]
  )
  const { talk, state, setup } = useTalk(id)
  const ai = aiStateOf(setup)
  const router = useRouter()
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const [removing, setRemoving] = useState(false)

  // Read once. What is said from then on is on the screen already.
  const history = useQuery({
    queryKey: ["file-conversation", id],
    queryFn: () => openConversation(id),
    staleTime: Infinity,
    gcTime: 0,
    retry: 1,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const { data, isPending, error } = history
  useEffect(() => {
    if (data) talk.load(data.messages)
  }, [data, talk])

  // A file that was only just added is explained without having to ask, and so is one Pika was asked to explain.
  const search = useSearchParams()
  const start = search.get("start")
  const spoken = search.get("aloud") === "1"
  const canStart = ai.kind === "ready" || ai.kind === "resting"
  const started = useRef<string | null>(null)
  useEffect(() => {
    if (!start) started.current = null
    if (!start || !data || setup.loading || started.current === start) return
    started.current = start
    router.replace(`${FILES_PAGE}/${id}`, { scroll: false })
    const label = Object.entries(starters(all)).find(([aim]) => aim === start)
    if (label && canStart)
      void talk.ask(label[1], { aim: start as Aim, spoken })
  }, [start, spoken, data, setup.loading, canStart, talk, router, id, all])

  // It can be asked about while the rest of it is still being worked out.
  const file = all ? null : subject.file
  useEffect(() => {
    if (file) void keepEmbedding(file, embedMore)
  }, [file])

  const clear = useMutation({
    mutationFn: () => clearConversation(id),
    onSuccess: () => talk.clear(),
    onError: (problem) =>
      toast.error("That didn't work", { description: problem.message }),
  })

  /* The question that was just asked goes to the top, so the answer is read from its beginning while it grows. */
  const { lines } = state
  const lastAsked = lines.findLastIndex(({ who }) => who === "you")
  const asked = lines[lastAsked]?.id
  const latest = useRef<HTMLDivElement>(null)
  const seen = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (asked === undefined || asked === seen.current) return
    const first = seen.current === undefined
    seen.current = asked
    latest.current?.scrollIntoView({
      block: "start",
      behavior: first ? "instant" : "smooth",
    })
  }, [asked])

  const canRead = usableLinks(setup, "speak").length > 0
  const draw = (from: number, to?: number) =>
    lines
      .slice(from, to)
      .map((line, index) => (
        <ThreadLine
          key={line.id}
          line={line}
          question={
            lines.slice(0, from + index).findLast(({ who }) => who === "you")
              ?.text ?? ""
          }
          files={names}
          ai={ai}
          state={state}
          canRead={canRead}
          talk={talk}
        />
      ))
  const split = lastAsked < 0 ? 0 : lastAsked
  const fresh = asked !== undefined && asked < 0

  return (
    <div
      className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-6xl flex-col px-4 pt-6 sm:px-6"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) talk.stop()
      }}
    >
      <Link
        href={FILES_PAGE}
        className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" />
        Files
      </Link>
      <header className="mt-3 flex items-start justify-between gap-3 border-b pb-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight break-words">
            {name}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {all
              ? `${subject.files.length} files, ${pagesText(subject.files.reduce((sum, { pages }) => sum + pages, 0))}`
              : `${subject.file.kind === "pdf" ? "PDF" : "Word"}, ${pagesText(subject.file.pages)}`}
            {!all &&
              subject.file.empty > 0 &&
              `. ${pagesText(subject.file.empty)} without text, like a scan or a picture, can't be read`}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="More">
              <EllipsisVerticalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              // The conversation can't be brought back.
              data-pika="never"
              disabled={!lines.length || clear.isPending}
              onSelect={() => clear.mutate()}
            >
              <SquarePenIcon />
              Start over
            </DropdownMenuItem>
            {!all && (
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => setRemoving(true)}
              >
                <TrashIcon />
                Remove file
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <div className="flex flex-1 flex-col lg:flex-row-reverse lg:gap-8">
        <Outline
          subject={subject}
          onAsk={(question) => void talk.ask(question)}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <div
            role="log"
            aria-label={`Conversation about ${name}`}
            // The music's button floats over the last bit.
            className="flex flex-1 flex-col gap-5 pt-6 pb-18"
          >
            {isPending && !lines.length && (
              <div className="space-y-3" role="status">
                <span className="sr-only">Opening the conversation</span>
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-5 w-full" />
                <Skeleton className="h-5 w-4/5" />
              </div>
            )}
            {error && (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/40 p-3 text-sm"
              >
                <p className="min-w-0 flex-1 basis-60">{error.message}</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void history.refetch()}
                >
                  <RotateCcwIcon />
                  Try again
                </Button>
              </div>
            )}
            {data && !lines.length && !(start && canStart) && (
              <Beginning all={all} ai={ai} talk={talk} />
            )}
            {draw(0, split)}
            {lines.length > 0 && (
              <div
                ref={latest}
                className={
                  fresh
                    ? "flex min-h-[calc(100dvh-15rem)] scroll-mt-20 flex-col gap-5"
                    : "flex scroll-mt-20 flex-col gap-5"
                }
              >
                {draw(split)}
                {state.phase === "idle" &&
                  !lines.at(-1)?.writing &&
                  (setup.loading ? (
                    // Their place, so the end of the page stays where it is.
                    <div aria-hidden className="h-8" />
                  ) : (
                    ai.kind === "ready" && (
                      <Starters all={all} lines={lines} talk={talk} />
                    )
                  ))}
              </div>
            )}
          </div>
          <div className="sticky bottom-0 -mx-1 px-1 pt-2 pb-4">
            <AskBox
              talk={talk}
              state={state}
              placeholder={all ? "Ask about your files" : "Ask about this file"}
            />
          </div>
        </div>
      </div>

      {removing && !all && (
        <RemoveFile
          file={subject.file}
          onClose={() => setRemoving(false)}
          onRemoved={() => {
            void queryClient.invalidateQueries({
              queryKey: trpc.files.overview.queryKey(),
            })
            router.push(FILES_PAGE)
          }}
        />
      )}
    </div>
  )
}
