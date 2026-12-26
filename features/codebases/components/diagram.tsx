"use client"

import type { ReactNode } from "react"
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type FitViewOptions,
  type Node,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react"
import "@xyflow/react/dist/style.css"
import { SparklesIcon, type LucideIcon } from "lucide-react"
import { useTheme } from "next-themes"
import { Skeleton } from "@/components/ui/skeleton"
import { useIsClient } from "@/hooks/use-is-client"
import { cn } from "@/lib/utils"

/** What all diagrams of a codebase are drawn with: boxes that can be pressed, and lines between them. */

/** What stands beside a diagram is as high as the diagram, so that both fit on the screen of a computer. */
export const TALL = "lg:h-[calc(100dvh-15rem)] lg:min-h-[26rem]"
export const PICTURE = `h-[min(68dvh,42rem)] min-h-[24rem] ${TALL}`

const LINE = "color-mix(in oklch, var(--muted-foreground) 40%, transparent)"
const FAINT = "color-mix(in oklch, var(--muted-foreground) 14%, transparent)"

// Handles only hold the lines; nothing is connected by hand here.
const HIDDEN = "pointer-events-none opacity-0"
const SIDES = [
  ["top", Position.Top],
  ["right", Position.Right],
  ["bottom", Position.Bottom],
  ["left", Position.Left],
] as const

/** Points on all four sides where lines can start and end. */
export function Anchors() {
  return SIDES.map(([side, position]) => (
    <span key={side}>
      <Handle
        id={`from-${side}`}
        type="source"
        position={position}
        className={HIDDEN}
      />
      <Handle
        id={`to-${side}`}
        type="target"
        position={position}
        className={HIDDEN}
      />
    </span>
  ))
}

/** Whether something is picked, and how the others step back then. */
export type Standing = "picked" | "near" | "far" | null

export type Box = {
  title: string
  /** What it is or where it is, in small. */
  under?: string
  icon?: LucideIcon
  /** "quiet": something outside of the code. "missing": it isn't there. */
  tone?: "quiet" | "missing"
  /** An AI has explained it already. */
  isExplained?: boolean
  standing: Standing
  /** What pressing it does, for those who can't see the diagram. */
  label: string
}

function BoxView({ data }: NodeProps<Node<Box, "box">>) {
  const { title, under, icon: Icon, tone, isExplained, standing, label } = data
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={standing === "picked"}
      title={title}
      className={cn(
        "relative flex h-full w-full cursor-pointer flex-col justify-center rounded-lg border bg-card px-3 text-left text-card-foreground shadow-xs transition-[border-color,opacity] outline-none hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50",
        // Solid, so that the lines behind it don't show through.
        tone === "quiet" &&
          "bg-[color-mix(in_oklch,var(--muted)_60%,var(--background))]",
        tone === "missing" &&
          "border-dashed bg-background text-muted-foreground shadow-none",
        standing === "picked" && "border-primary ring-2 ring-primary/50",
        standing === "far" && "opacity-45"
      )}
    >
      <Anchors />
      <span className="flex min-w-0 items-center gap-1.5">
        {Icon && (
          <Icon
            aria-hidden
            className="size-3.5 shrink-0 text-muted-foreground"
          />
        )}
        <span
          className={cn(
            "min-w-0 text-[13px] leading-tight font-medium",
            under ? "line-clamp-2 break-words" : "truncate"
          )}
        >
          {title}
        </span>
      </span>
      {under && (
        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
          {under}
        </span>
      )}
      {isExplained && (
        <SparklesIcon
          aria-hidden
          className="absolute top-1.5 right-1.5 size-3 text-primary"
        />
      )}
    </button>
  )
}

type Rect = { x: number; y: number; width: number; height: number }

/** The sides a line connects, so that it doesn't run through its own boxes. */
export function sidesFor(from: Rect, to: Rect) {
  if (to.y >= from.y + from.height)
    return { sourceHandle: "from-bottom", targetHandle: "to-top" }
  if (from.y >= to.y + to.height)
    return { sourceHandle: "from-top", targetHandle: "to-bottom" }
  return to.x > from.x
    ? { sourceHandle: "from-right", targetHandle: "to-left" }
    : { sourceHandle: "from-left", targetHandle: "to-right" }
}

export type Line = {
  from: string
  to: string
  weight?: number
  label?: string
  /** It leads to something that isn't there. */
  isLoose?: boolean
}

/** Lines between boxes. Those of what is picked stand out, with what is known about them. */
export function edgesFor(
  lines: Line[],
  rects: Map<string, Rect>,
  picked: string | null,
  /** What is known about every line is shown, and not only for what is picked. */
  isLabelled = false
): Edge[] {
  return lines.flatMap(({ from, to, weight = 1, label, isLoose }) => {
    const [a, b] = [rects.get(from), rects.get(to)]
    if (!a || !b) return []
    const isOn = picked !== null && (from === picked || to === picked)
    const color = isOn ? "var(--primary)" : picked === null ? LINE : FAINT
    return [
      {
        id: `${from} > ${to}`,
        source: from,
        target: to,
        ...sidesFor(a, b),
        zIndex: isOn ? 1 : 0,
        style: {
          stroke: color,
          strokeWidth:
            1 + Math.min(2, Math.log2(weight + 1) / 3) + (isOn ? 0.5 : 0),
          ...(isLoose ? { strokeDasharray: "4 4" } : {}),
        },
        markerEnd: { type: MarkerType.ArrowClosed, color },
        ...((isOn || (isLabelled && picked === null)) && label
          ? {
              label,
              labelStyle: { fill: "var(--foreground)", fontSize: 11 },
              labelBgStyle: { fill: "var(--background)", fillOpacity: 0.92 },
              labelBgPadding: [5, 3] as [number, number],
              labelBgBorderRadius: 4,
            }
          : {}),
      },
    ]
  })
}

/** How a box stands to what is picked. */
export function standingOf(
  id: string,
  picked: string | null,
  lines: Line[]
): Standing {
  if (picked === null) return null
  if (id === picked) return "picked"
  return lines.some(
    ({ from, to }) =>
      (from === picked && to === id) || (to === picked && from === id)
  )
    ? "near"
    : "far"
}

export const boxNode = (id: string, rect: Rect, data: Box): Node => ({
  id,
  type: "box",
  position: { x: rect.x, y: rect.y },
  width: rect.width,
  height: rect.height,
  data,
})

const boxTypes: NodeTypes = { box: BoxView }

/** A diagram to look around in. Pressing a box is told to `onPress`, pressing beside one to `onClear`. */
export function Diagram({
  name,
  label,
  nodes,
  edges,
  types = boxTypes,
  fit,
  onPress,
  onClear,
  children,
}: {
  /** Another picture starts from its own first view. */
  name: string
  label: string
  nodes: Node[]
  edges: Edge[]
  types?: NodeTypes
  fit?: FitViewOptions
  onPress: (id: string) => void
  onClear: () => void
  children?: ReactNode
}) {
  const isClient = useIsClient()
  const { resolvedTheme } = useTheme()
  return (
    <section
      aria-label={label}
      className={cn(
        "relative overflow-hidden rounded-xl border bg-muted/20",
        PICTURE
      )}
    >
      {isClient ? (
        <ReactFlow
          key={name}
          nodes={nodes}
          edges={edges}
          nodeTypes={types}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          deleteKeyCode={null}
          zoomOnScroll={false}
          zoomOnDoubleClick={false}
          preventScrolling={false}
          minZoom={0.15}
          maxZoom={1.75}
          fitView
          fitViewOptions={{ padding: 0.06, maxZoom: 1, ...fit }}
          colorMode={resolvedTheme === "dark" ? "dark" : "light"}
          onNodeClick={(_, node) => onPress(node.id)}
          onPaneClick={onClear}
        >
          <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
          <Controls showInteractive={false} />
          {children}
        </ReactFlow>
      ) : (
        <Skeleton className="size-full rounded-none" />
      )}
    </section>
  )
}
