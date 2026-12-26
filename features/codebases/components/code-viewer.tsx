"use client"

import { useEffect, useRef } from "react"
import { useQuery } from "@tanstack/react-query"
import { WorkflowIcon } from "lucide-react"
import { ErrorState } from "@/components/error/error-state"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { codeOptions } from "../client/queries"
import { useCodebase } from "../hooks/use-codebase"
import type { GraphFile } from "../lib/graph"
import { nameOf } from "../lib/language"
import type { Ref } from "../lib/refs"
import { counted } from "../lib/say"

/** Files longer than this come in parts (server/service.ts). */
const WHOLE = 3000

function Lines({ file, place }: { file: GraphFile; place: Ref }) {
  const { id } = useCodebase()
  const { line = 1, end = line } = place
  const { data, error, refetch } = useQuery(
    codeOptions(
      id,
      file,
      file.lines > WHOLE ? Math.max(1, line - (line % 1000)) : undefined
    )
  )
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (data && place.line)
      box.current
        ?.querySelector(`[data-line="${place.line}"]`)
        ?.scrollIntoView({ block: "center" })
  }, [data, place.line])

  if (error)
    return (
      <div className="p-4">
        <ErrorState
          compact
          title="This file could not be opened"
          description={error.message}
          error={error}
          onRetry={() => void refetch()}
          retry
        />
      </div>
    )
  if (!data)
    return (
      <div role="status" className="space-y-2 p-4">
        <span className="sr-only">Opening the file</span>
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    )
  const lines = data.text.split("\n")
  const last = data.from + lines.length - 1
  const room = `${String(last).length + 1}ch`
  return (
    <div
      ref={box}
      // The keys that scroll need something to scroll.
      tabIndex={0}
      className="min-h-0 flex-1 overflow-auto pb-10 outline-none"
    >
      {data.from > 1 && (
        <p className="px-4 py-2 text-xs text-muted-foreground">
          This file is very long. It starts here at line {data.from}.
        </p>
      )}
      <pre className="w-max min-w-full font-mono text-xs leading-5">
        {lines.map((text, index) => {
          const number = data.from + index
          const isOn =
            place.line !== undefined && number >= line && number <= end
          return (
            <div
              key={number}
              data-line={number}
              className={cn("flex", isOn && "bg-primary/10")}
            >
              <span
                aria-hidden
                className={cn(
                  "sticky left-0 shrink-0 border-r bg-popover px-3 text-right text-muted-foreground select-none",
                  isOn && "border-r-primary text-primary"
                )}
                style={{ minWidth: `calc(${room} + 1.5rem)` }}
              >
                {number}
              </span>
              <code className="px-3 whitespace-pre">{text || " "}</code>
            </div>
          )
        })}
      </pre>
      {last < data.lines && (
        <p className="px-4 py-2 text-xs text-muted-foreground">
          {counted(data.lines - last, "more line")} below.
        </p>
      )}
    </div>
  )
}

/** The code itself, at the lines that something is about. */
export function CodeViewer({
  place,
  onClose,
}: {
  place: Ref | null
  onClose: () => void
}) {
  const { graph, lookInside } = useCodebase()
  const file = place && graph.files.find(({ path }) => path === place.path)
  return (
    <Sheet open={Boolean(file)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:w-[min(58rem,92vw)] data-[side=right]:sm:max-w-none">
        {file && place && (
          <>
            <SheetHeader className="flex-row items-center gap-3 border-b pr-12">
              <div className="min-w-0 flex-1">
                <SheetTitle className="truncate">
                  {nameOf(file.path)}
                </SheetTitle>
                <SheetDescription className="font-mono text-xs break-all">
                  {file.path}
                </SheetDescription>
              </div>
              {file.kind === "code" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => lookInside(file.path)}
                >
                  <WorkflowIcon />
                  <span className="max-sm:sr-only">Draw this file</span>
                </Button>
              )}
            </SheetHeader>
            <Lines key={file.path} file={file} place={place} />
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
