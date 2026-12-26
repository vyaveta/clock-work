"use client"

import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  BoxIcon,
  BracesIcon,
  ComponentIcon,
  PlayIcon,
  SquareFunctionIcon,
  ArrowRightLeftIcon,
  type LucideIcon,
} from "lucide-react"
import { ErrorState } from "@/components/error/error-state"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { codeOptions } from "../client/queries"
import { useCodebase } from "../hooks/use-codebase"
import { useNarrow } from "../hooks/use-narrow"
import { START, type ItemKind } from "../lib/facts"
import type { GraphFile } from "../lib/graph"
import { nameOf } from "../lib/language"
import { placeRows, rowsOf, strongest } from "../lib/layout"
import { insideOf } from "../lib/parts"
import { keyOf } from "../lib/targets"
import type { Code } from "../types"
import { boxNode, Diagram, edgesFor, PICTURE, standingOf } from "./diagram"

const ICONS: Record<ItemKind, LucideIcon> = {
  function: SquareFunctionIcon,
  method: SquareFunctionIcon,
  component: ComponentIcon,
  class: BoxIcon,
  type: BracesIcon,
  value: BracesIcon,
  route: ArrowRightLeftIcon,
  start: PlayIcon,
}

const SIZE = { width: 196, height: 60 }

function Inside({ file, code }: { file: GraphFile; code: Code }) {
  const { notes, level, picked, pick, openCode } = useCodebase()
  const isNarrow = useNarrow()
  const { items, links, rects } = useMemo(() => {
    const { items, links } = insideOf(code.facts)
    const lines = links.map(([from, to]) => ({
      from: items[from].name,
      to: items[to].name,
      weight: 1,
    }))
    const { places } = placeRows(
      rowsOf(
        items.map(({ name }) => name),
        lines,
        isNarrow ? 2 : 4
      ),
      new Map(items.map(({ name }) => [name, { id: name, ...SIZE }])),
      isNarrow ? { x: 16, y: 48 } : { x: 32, y: 60 }
    )
    return {
      items,
      links: strongest(lines, items.length * 2),
      rects: new Map(
        [...places].map(([name, place]) => [name, { ...place, ...SIZE }])
      ),
    }
  }, [code.facts, isNarrow])

  if (!items.length)
    return (
      <section
        className={cn(
          "flex flex-col items-center justify-center gap-3 rounded-xl border bg-muted/20 p-6 text-center",
          PICTURE
        )}
      >
        <p className="max-w-sm text-sm text-muted-foreground">
          There are no functions in this file to draw. Its code says it best.
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => openCode({ path: file.path })}
        >
          Open the code
        </Button>
      </section>
    )
  const targetOf = (name: string) =>
    ({ kind: "item", path: file.path, name }) as const
  const on =
    picked?.kind === "item" &&
    picked.path === file.path &&
    rects.has(picked.name)
      ? picked.name
      : null
  const explained = new Set(
    notes.filter((note) => note.level === level).map(({ target }) => target)
  )
  return (
    <Diagram
      name={`${file.path} ${isNarrow}`}
      label={`What is in ${nameOf(file.path)}`}
      nodes={items.map(({ name, kind, line, about }) =>
        boxNode(name, rects.get(name)!, {
          title: name === START ? "What runs first" : name,
          under: about || `line ${line}`,
          icon: ICONS[kind],
          isExplained: explained.has(keyOf(targetOf(name))),
          standing: standingOf(name, on, links),
          label: `${name === START ? "What runs first" : name}, line ${line}`,
        })
      )}
      edges={edgesFor(links, rects, on)}
      fit={
        isNarrow
          ? { nodes: items.slice(0, 6).map(({ name }) => ({ id: name })) }
          : { minZoom: 0.45 }
      }
      onPress={(name) => pick(targetOf(name))}
      onClear={() => pick(null)}
    />
  )
}

/** What is inside of one file: its functions, and which of them use each other. */
export function FileDiagram({ file }: { file: GraphFile }) {
  const { id } = useCodebase()
  const { data, error, refetch } = useQuery(codeOptions(id, file))
  if (data) return <Inside file={file} code={data} />
  if (error)
    return (
      <ErrorState
        compact
        title="This file could not be opened"
        description={error.message}
        error={error}
        onRetry={() => void refetch()}
        retry
      />
    )
  return (
    <div role="status">
      <span className="sr-only">Opening the file</span>
      <Skeleton className={cn("rounded-xl", PICTURE)} />
    </div>
  )
}
