"use client"

import { useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
  ArrowLeftIcon,
  ArrowUpIcon,
  ChevronRightIcon,
  EllipsisVerticalIcon,
  FilePlusIcon,
  PencilIcon,
  SquarePenIcon,
  TrashIcon,
  XIcon,
} from "lucide-react"
import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { aiStateOf } from "@/features/documents/components/get-ready"
import { usableLinks, usePikaSetup } from "@/features/pika/hooks/use-pika-setup"
import { CODEBASES_PAGE } from "@/features/pika/lib/guides"
import { cn } from "@/lib/utils"
import { clearTalk } from "../client/api"
import { codebaseOptions } from "../client/queries"
import type { Upload } from "../client/uploads"
import {
  CodebaseContext,
  VIEWS,
  type OpenCodebase,
  type View,
} from "../hooks/use-codebase"
import { useExplaining } from "../hooks/use-explaining"
import { useLevel } from "../hooks/use-level"
import { hasCode, ROOM } from "../lib/digest"
import type { Graph } from "../lib/graph"
import { nameOf as fileName } from "../lib/language"
import type { Overview } from "../lib/overview"
import { drawnFiles, filesIn, folderIn, isRest, partsOf } from "../lib/parts"
import { parseRef, refFinder, refText } from "../lib/refs"
import { counted, filesText } from "../lib/say"
import { mainRequest } from "../lib/steps"
import {
  isThere,
  pickedKey,
  pickedOf,
  requestName,
  type Picked,
} from "../lib/targets"
import { trailOf } from "../lib/trail"
import type { Codebase, Note } from "../types"
import { AskTab } from "./ask-tab"
import { CodeViewer } from "./code-viewer"
import { PICTURE, TALL } from "./diagram"
import { DrawnDiagram } from "./drawn-diagram"
import { Explanation } from "./explanation"
import { FileDiagram } from "./file-diagram"
import { LevelPicker } from "./level-picker"
import { MapDiagram } from "./map-diagram"
import { Panel, titleOf } from "./panel"
import { RemoveCodebase } from "./remove-codebase"
import { RenameCodebase } from "./rename-codebase"
import { RequestView } from "./request-view"
import { TableDiagram } from "./table-diagram"
import { UpdateCode } from "./update-code"
import { UploadState } from "./upload-state"

const TABS = ["explain", "ask"] as const

const overviewIn = (note: Note | undefined): Overview | null =>
  note?.body.kind === "overview" ? note.body.overview : null

/** Under a diagram: what it doesn't show, and how to read it. */
const HINTS: Record<View, string> = {
  overview:
    "An arrow leads from a box to what it uses. Only the strongest are drawn: press a box to see all of its own.",
  requests:
    "Each step stands under the one that leads to it. Press one to see what it does.",
  tables:
    "A line leads from the field that points somewhere to the table it points to.",
}

/** The way into the box that is looked into, to go back out. */
function Trail({
  within,
  onOpen,
}: {
  within: string
  onOpen: (id: string) => void
}) {
  const trail = trailOf(within)
  return (
    <nav aria-label="Where you are in the code" className="min-w-0">
      <ol className="flex flex-wrap items-center gap-x-1 text-sm">
        {trail.map(({ id, name }, index) => (
          <li key={id} className="flex min-w-0 items-center gap-1">
            {index > 0 && (
              <ChevronRightIcon
                aria-hidden
                className="size-3.5 shrink-0 text-muted-foreground"
              />
            )}
            {index === trail.length - 1 ? (
              <span aria-current="location" className="truncate font-medium">
                {name}
              </span>
            ) : (
              <button
                type="button"
                className="truncate text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:underline"
                onClick={() => onOpen(id)}
              >
                {name}
              </button>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** Without code there is nothing to map, but an AI can draw what a readme says. */
function NothingToMap() {
  return (
    <section
      className={cn(
        "flex flex-col items-center justify-center gap-4 rounded-xl border bg-muted/20 p-6 text-center",
        PICTURE
      )}
    >
      <div className="max-w-md space-y-1">
        <h2 className="font-medium">There is no code in here to map</h2>
        <p className="text-sm text-balance text-muted-foreground">
          I can draw it from what the text says. That is only as right as the
          text is, because there is no code to compare it with.
        </p>
      </div>
      <Explanation
        target={{ kind: "overview" }}
        ask="Draw it from the text"
        show={() => null}
      />
    </section>
  )
}

/** A codebase: its diagrams, what each part of them does, and asking about it. */
export function CodebaseView({
  codebase,
  graph,
  upload,
}: {
  codebase: Codebase
  graph: Graph
  /** A newer version is on its way. */
  upload?: Upload
}) {
  const { id, name, notes } = codebase
  const client = useQueryClient()
  const router = useRouter()
  const [level, setLevel] = useLevel()
  const setup = usePikaSetup()
  const explaining = useExplaining(id, level, setup.refresh)
  const [url, setUrl] = useQueryStates({
    view: parseAsStringLiteral(VIEWS).withDefault("overview"),
    in: parseAsString.withDefault(""),
    box: parseAsString,
    request: parseAsString,
    tab: parseAsStringLiteral(TABS).withDefault("explain"),
    code: parseAsString,
  })
  const [acting, setActing] = useState<"update" | "rename" | "remove" | null>(
    null
  )
  /** A table that was chosen beside the diagram, which then goes there. */
  const [focus, setFocus] = useState<string | null>(() => {
    const picked = pickedOf(url.box ?? "")
    return picked?.kind === "table" ? picked.name : null
  })
  const top = useRef<HTMLDivElement>(null)
  const side = useRef<HTMLElement>(null)
  const asker = useRef<{
    ask: (question: string) => void
    clear: () => void
  } | null>(null)

  /* What there is to see. A link can be older than the code, so what isn't there any more is left out. */
  const isCode = hasCode(graph)
  const only = useMemo(() => {
    const drawn = drawnFiles(graph.files)
    const file = graph.files[drawn[0]]
    return drawn.length === 1 && file.kind === "code" ? file.path : null
  }, [graph])
  // A single file is looked into right away.
  const within =
    only ?? (url.in && filesIn(graph, url.in).length > 0 ? url.in : "")
  const parts = useMemo(() => partsOf(graph, within), [graph, within])
  const file = graph.files.find(({ path }) => path === within)
  const views = [
    { id: "overview" as const, label: "Overview", count: 0 },
    {
      id: "requests" as const,
      label: "Requests",
      count: graph.requests.length,
    },
    { id: "tables" as const, label: "Tables", count: graph.tables.length },
  ].filter(({ id, count }) => id === "overview" || count > 0)
  const view = views.some(({ id }) => id === url.view) ? url.view : "overview"
  const request =
    graph.requests.find((one) => requestName(one) === url.request) ??
    mainRequest(graph.requests)
  const picked = useMemo(() => {
    const picked = pickedOf(url.box ?? "")
    return picked && isThere(graph, picked) ? picked : null
  }, [graph, url.box])
  const subject: Picked | null =
    picked ??
    (view === "requests" && request
      ? { kind: "request", name: requestName(request) }
      : view === "tables"
        ? null
        : within
          ? { kind: "part", id: within }
          : { kind: "overview" })

  /* What an AI has said about the whole. */
  const all = notes.filter(({ target }) => target === "overview")
  const own = all.find((note) => note.level === level)
  const overview = overviewIn(own)
  const some = overview ?? overviewIn(all[0])
  const drawnBy = overview?.drawn
    ? own
    : all.find((note) => overviewIn(note)?.drawn)
  const drawn = overviewIn(drawnBy)?.drawn ?? null

  const find = useMemo(() => refFinder(graph.files), [graph])
  const nameOf = (part: string) => {
    const said = some?.parts.find(({ id }) => id === part)?.name
    if (said) return said
    const drawn = parts.find(({ id }) => id === part)
    if (drawn) return drawn.name
    const folder = folderIn(part)
    const short = folder.endsWith("/")
      ? (folder.split("/").at(-2) ?? folder)
      : fileName(folder)
    return isRest(part) ? `Rest of ${short || "it"}` : short
  }
  const [first] = usableLinks(setup, "think")
  const provider = first && (first.service.id as keyof typeof ROOM)

  const pick = (next: Picked | null) => {
    setFocus(null)
    void setUrl({ box: next && pickedKey(next), tab: "explain" })
  }
  const goTo = (next: Partial<Record<keyof typeof url, string | null>>) => {
    void setUrl(
      { box: null, code: null, tab: "explain", ...next } as Parameters<
        typeof setUrl
      >[0],
      { history: "push" }
    )
    // On a phone, the button for it can be far below the diagram.
    if (top.current && top.current.getBoundingClientRect().top < 0)
      top.current.scrollIntoView({ block: "start", behavior: "smooth" })
  }
  const open: OpenCodebase = {
    id,
    name,
    graph,
    notes,
    overview,
    drawn,
    level,
    setLevel,
    ai: aiStateOf(setup),
    speaker:
      provider && provider in ROOM
        ? { name: first.service.name, provider }
        : null,
    explaining,
    view,
    hasCode: isCode,
    within,
    parts,
    picked,
    pick,
    lookInside: (id) => goTo({ view: "overview", in: id || null }),
    showRequest: (name) => goTo({ view: "requests", request: name }),
    showTable: (name) => {
      setFocus(name)
      if (view === "tables")
        void setUrl({ box: `table:${name}`, tab: "explain" })
      else goTo({ view: "tables", box: `table:${name}` })
    },
    nameOf,
    find,
    openCode: (place) =>
      void setUrl({ code: refText(place) }, { history: "push" }),
    update: () => setActing("update"),
  }

  const clear = useMutation({
    mutationFn: () => clearTalk(id),
    onSuccess: () => {
      asker.current?.clear()
      client.setQueryData(
        codebaseOptions(id).queryKey,
        (codebase) => codebase && { ...codebase, talk: [] }
      )
      toast.success("You can start over.")
    },
    onError: (error) =>
      toast.error("That didn't work", { description: error.message }),
  })
  const ask = (question: string) => {
    void setUrl({ tab: "ask" })
    asker.current?.ask(question)
  }
  const lines = graph.files.reduce((sum, file) => sum + file.lines, 0)
  const showPanel = () =>
    side.current?.scrollIntoView({ block: "start", behavior: "smooth" })

  return (
    <CodebaseContext value={open}>
      {/* On a phone, the music button floats over the end of the page. */}
      <div
        ref={top}
        className="mx-auto w-full max-w-[110rem] space-y-4 px-4 pt-5 pb-24 sm:px-6 lg:pb-5"
      >
        <header>
          <Link
            href={CODEBASES_PAGE}
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground lg:hidden"
          >
            <ArrowLeftIcon className="size-4" />
            Codebases
          </Link>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <div className="min-w-0 flex-1 basis-60">
              <h1 className="text-xl font-semibold tracking-tight break-words">
                {name}
              </h1>
              <p className="text-sm text-muted-foreground">
                {filesText(graph.files.length)}, {counted(lines, "line")}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <LevelPicker />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="More">
                    <EllipsisVerticalIcon />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem onSelect={() => setActing("update")}>
                    <FilePlusIcon />
                    Add or update files
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setActing("rename")}>
                    <PencilIcon />
                    Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    // The conversation can't be brought back.
                    data-pika="never"
                    disabled={clear.isPending}
                    onSelect={() => clear.mutate()}
                  >
                    <SquarePenIcon />
                    Clear the questions
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => setActing("remove")}
                  >
                    <TrashIcon />
                    Remove
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>

        {upload && (
          <section
            aria-label="Newer files"
            className="rounded-xl border bg-card p-4"
          >
            <UploadState upload={upload} />
          </section>
        )}

        {(views.length > 1 || (within && !only)) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {views.length > 1 && (
              <Tabs
                value={view}
                onValueChange={(next) =>
                  goTo({ view: next === "overview" ? null : next })
                }
              >
                <TabsList aria-label="Diagrams">
                  {views.map(({ id, label, count }) => (
                    <TabsTrigger key={id} value={id} className="px-2.5">
                      {label}
                      {count > 0 && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {count.toLocaleString("en")}
                        </span>
                      )}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            )}
            {view === "overview" && within && !only && (
              <Trail within={within} onOpen={open.lookInside} />
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_23rem] xl:grid-cols-[minmax(0,1fr)_27rem]">
          <div className="min-w-0 space-y-2">
            {view === "requests" && request ? (
              <RequestView key={requestName(request)} request={request} />
            ) : view === "tables" ? (
              <TableDiagram focus={focus} />
            ) : file && file.kind === "code" ? (
              <FileDiagram key={file.path} file={file} />
            ) : isCode ? (
              <MapDiagram key={within} />
            ) : drawn ? (
              <DrawnDiagram drawn={drawn} />
            ) : (
              <NothingToMap />
            )}
            <p className="text-xs text-muted-foreground">
              {view === "overview" && !isCode
                ? drawn &&
                  `Drawn by ${drawnBy?.by} from what the text says. There is no code to compare it with.`
                : view === "overview" && file
                  ? "An arrow leads from a function to one that it uses."
                  : HINTS[view]}
            </p>
            {/* On a phone, what is said about a box is further down. */}
            {picked && (
              <div className="sticky bottom-3 z-10 flex items-center gap-1 rounded-xl border bg-popover p-1.5 pl-3 shadow-lg lg:hidden">
                <p className="min-w-0 flex-1 truncate text-sm font-medium">
                  {titleOf(picked, nameOf)}
                </p>
                <Button size="sm" onClick={showPanel}>
                  What is it?
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Let go of it"
                  onClick={() => pick(null)}
                >
                  <XIcon />
                </Button>
              </div>
            )}
          </div>

          <aside
            ref={side}
            aria-label="About it"
            className={cn(
              "flex min-w-0 scroll-mt-4 flex-col rounded-xl border bg-card",
              TALL
            )}
          >
            <div className="flex items-center justify-between gap-2 border-b p-2">
              <Tabs
                value={url.tab}
                onValueChange={(tab) =>
                  void setUrl({ tab: tab === "ask" ? "ask" : null })
                }
              >
                <TabsList aria-label="Explain or ask">
                  <TabsTrigger value="explain" className="px-3">
                    Explain
                  </TabsTrigger>
                  <TabsTrigger value="ask" className="px-3">
                    Ask
                  </TabsTrigger>
                </TabsList>
              </Tabs>
              <Button
                size="sm"
                variant="ghost"
                className="text-muted-foreground lg:hidden"
                onClick={() =>
                  top.current?.scrollIntoView({
                    block: "start",
                    behavior: "smooth",
                  })
                }
              >
                <ArrowUpIcon />
                Diagram
              </Button>
              {picked && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-muted-foreground max-lg:hidden"
                  onClick={() => pick(null)}
                >
                  <XIcon />
                  Let go
                </Button>
              )}
            </div>
            {url.tab === "explain" && (
              <div
                // Something else starts at its top.
                key={subject ? pickedKey(subject) : "tables"}
                className="min-h-0 flex-1 space-y-5 p-4 lg:overflow-y-auto"
              >
                <Panel subject={subject} onAsk={ask} />
              </div>
            )}
            <AskTab
              isOpen={url.tab === "ask"}
              subject={subject}
              kept={codebase.talk}
              askerRef={asker}
            />
          </aside>
        </div>

        <CodeViewer
          place={url.code ? parseRef(url.code) : null}
          onClose={() => void setUrl({ code: null })}
        />
        {acting === "update" && (
          <UpdateCode
            codebase={codebase}
            missing={graph.missing.map(({ name }) => name)}
            onClose={() => setActing(null)}
          />
        )}
        {acting === "rename" && (
          <RenameCodebase codebase={codebase} onClose={() => setActing(null)} />
        )}
        {acting === "remove" && (
          <RemoveCodebase
            codebase={codebase}
            onClose={() => setActing(null)}
            onRemoved={() => router.push(CODEBASES_PAGE)}
          />
        )}
      </div>
    </CodebaseContext>
  )
}
