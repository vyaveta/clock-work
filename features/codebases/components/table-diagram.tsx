"use client"

import { useEffect, useMemo } from "react"
import {
  Handle,
  MarkerType,
  Position,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react"
import { KeyRoundIcon, LinkIcon, TableIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { useCodebase } from "../hooks/use-codebase"
import { useNarrow } from "../hooks/use-narrow"
import type { Field } from "../lib/facts"
import type { Graph } from "../lib/graph"
import { placeColumns, type Size } from "../lib/layout"
import { Anchors, Diagram, standingOf, type Standing } from "./diagram"

const WIDTH = 236
const HEAD = 36
const ROW = 22
/** With more tables than this, only what links them is shown. */
const FEW = 12
const FIELDS = 14

type Shown = Field & { isLink: boolean }
type TableBox = {
  name: string
  fields: Shown[]
  /** How many fields aren't shown. */
  more: number
  standing: Standing
}

const HIDDEN = "pointer-events-none opacity-0"

function TableView({ data }: NodeProps<Node<TableBox, "table">>) {
  const { name, fields, more, standing } = data
  return (
    <button
      type="button"
      aria-label={`Table ${name}`}
      aria-pressed={standing === "picked"}
      className={cn(
        "relative flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-lg border bg-card text-left text-card-foreground shadow-xs transition-[border-color,opacity] outline-none hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50",
        standing === "picked" && "border-primary ring-2 ring-primary/50",
        standing === "far" && "opacity-45"
      )}
    >
      <span
        className="relative flex shrink-0 items-center gap-1.5 border-b bg-muted/60 px-2.5 text-[13px] font-medium"
        style={{ height: HEAD }}
      >
        <TableIcon
          aria-hidden
          className="size-3.5 shrink-0 text-muted-foreground"
        />
        <span className="truncate">{name}</span>
        <Anchors />
      </span>
      {fields.map(({ name, type, key, isLink }) => (
        <span
          key={name}
          className="relative flex shrink-0 items-center gap-1.5 px-2.5 text-[11px]"
          style={{ height: ROW }}
        >
          {key ? (
            <KeyRoundIcon aria-hidden className="size-3 shrink-0" />
          ) : isLink ? (
            <LinkIcon
              aria-hidden
              className="size-3 shrink-0 text-muted-foreground"
            />
          ) : (
            <span aria-hidden className="size-3 shrink-0" />
          )}
          <span className="min-w-0 flex-1 truncate">{name}</span>
          <span className="max-w-20 shrink-0 truncate font-mono text-[10px] text-muted-foreground">
            {type}
          </span>
          {isLink &&
            ([Position.Left, Position.Right] as const).map((side) => (
              <Handle
                key={side}
                id={`${name}-${side}`}
                type="source"
                position={side}
                className={HIDDEN}
              />
            ))}
        </span>
      ))}
      {more > 0 && (
        <span
          className="flex shrink-0 items-center px-2.5 text-[11px] text-muted-foreground"
          style={{ height: ROW }}
        >
          and {more} more
        </span>
      )}
    </button>
  )
}

const types = { table: TableView }

/** The fields of a table that are drawn. The panel lists all of them. */
function shownFields(graph: Graph, table: number): Omit<TableBox, "standing"> {
  const { name, fields } = graph.tables[table]
  const links = new Set(
    graph.tableLinks.flatMap(({ from, field, many }) =>
      from === table && !many ? [field] : []
    )
  )
  const all = fields.map((field) => ({
    ...field,
    isLink: links.has(field.name),
  }))
  const main = all.filter(({ key, isLink }) => key || isLink)
  const shown =
    graph.tables.length > FEW
      ? main
      : all.length > FIELDS
        ? all.filter(
            (field, index) =>
              field.key || field.isLink || index < FIELDS - main.length
          )
        : all
  return {
    name,
    fields: shown.slice(0, 24),
    more: all.length - Math.min(shown.length, 24),
  }
}

/** Goes to a table that was chosen somewhere else than in the diagram. */
function Focus({ id }: { id: string | null }) {
  const { fitView } = useReactFlow()
  useEffect(() => {
    if (id)
      void fitView({
        nodes: [{ id }],
        duration: 400,
        maxZoom: 1,
        minZoom: 0.8,
      })
  }, [id, fitView])
  return null
}

/** The tables of the database, and which field of one leads to another. */
export function TableDiagram({ focus }: { focus: string | null }) {
  const { graph, picked, pick } = useCodebase()
  const isNarrow = useNarrow()
  const { tables, tableLinks } = graph
  const { boxes, rects } = useMemo(() => {
    const boxes = graph.tables.map((_, index) => shownFields(graph, index))
    const sizes = boxes.map(
      ({ name, fields, more }): Size => ({
        id: name,
        width: WIDTH,
        height: HEAD + ROW * (fields.length + (more > 0 ? 1 : 0)) + 4,
      })
    )
    const { places } = placeColumns(
      sizes,
      graph.tableLinks.map(({ from, to }) => ({
        from: graph.tables[from].name,
        to: graph.tables[to].name,
      })),
      isNarrow ? 2 : graph.tables.length > 30 ? 8 : 5
    )
    return {
      boxes,
      rects: new Map(
        sizes.map((size) => [size.id, { ...size, ...places.get(size.id)! }])
      ),
    }
  }, [graph, isNarrow])

  const on = picked?.kind === "table" ? picked.name : null
  const lines = tableLinks
    .filter(({ from, to }) => from !== to)
    .map(({ from, to, field, many }) => ({
      from: tables[from].name,
      to: tables[to].name,
      field,
      many,
    }))
  const edges = lines.map(({ from, to, field, many }): Edge => {
    const [a, b] = [rects.get(from)!, rects.get(to)!]
    // In the same column, it goes around the outside.
    const right = b.x > a.x || b.x === a.x
    const isShown = boxes
      .find(({ name }) => name === from)!
      .fields.some(({ name, isLink }) => name === field && isLink)
    const isOn = on !== null && (from === on || to === on)
    const color = isOn
      ? "var(--primary)"
      : `color-mix(in oklch, var(--muted-foreground) ${on === null ? 45 : 16}%, transparent)`
    const side = right ? Position.Right : Position.Left
    return {
      id: `${from}.${field} > ${to}`,
      source: from,
      target: to,
      sourceHandle: isShown ? `${field}-${side}` : `from-${side}`,
      targetHandle: b.x > a.x ? "to-left" : "to-right",
      type: "smoothstep",
      zIndex: isOn ? 1 : 0,
      style: {
        stroke: color,
        strokeWidth: isOn ? 1.75 : 1.25,
        ...(many ? { strokeDasharray: "4 4" } : {}),
      },
      markerEnd: { type: MarkerType.ArrowClosed, color },
    }
  })

  // All of many tables would be too small to read, so it begins where most of them meet.
  const degree = (name: string) =>
    lines.filter(({ from, to }) => from === name || to === name).length
  const hub = [...tables].sort((a, b) => degree(b.name) - degree(a.name))[0]
  const fit =
    tables.length > (isNarrow ? 4 : 16) && hub
      ? {
          nodes: [
            { id: hub.name },
            ...lines
              .flatMap(({ from, to }) =>
                from === hub.name ? [to] : to === hub.name ? [from] : []
              )
              .slice(0, isNarrow ? 2 : 6)
              .map((id) => ({ id })),
          ],
          minZoom: 0.55,
        }
      : { minZoom: 0.4 }
  return (
    <Diagram
      name={`tables ${isNarrow}`}
      label="The tables of the database"
      types={types}
      nodes={boxes.map((box) => {
        const { x, y, width, height } = rects.get(box.name)!
        return {
          id: box.name,
          type: "table",
          position: { x, y },
          width,
          height,
          data: { ...box, standing: standingOf(box.name, on, lines) },
        }
      })}
      edges={edges}
      fit={fit}
      onPress={(name) => pick({ kind: "table", name })}
      onClear={() => pick(null)}
    >
      <Focus id={focus} />
    </Diagram>
  )
}
