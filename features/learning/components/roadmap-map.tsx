"use client"

import { useState, useSyncExternalStore } from "react"
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react"
import "@xyflow/react/dist/style.css"
import { useTheme } from "next-themes"
import { Skeleton } from "@/components/ui/skeleton"
import { useIsClient } from "@/hooks/use-is-client"
import { cn } from "@/lib/utils"
import { duration } from "../lib/dates"
import { NODE_SIZE, layoutRoadmap } from "../lib/layout"
import { topicNumbers } from "../lib/roadmap"
import { isLocked, nextTopics } from "../lib/schedule"
import type { LearningPlan, TopicStatus } from "../types"
import { Meter } from "./figures"
import { DIFFICULTY_LABEL, StatusIcon } from "./status"

type ModuleData = { number: number; title: string; done: number; total: number }
type TopicData = {
  number: string
  title: string
  minutes: number
  difficulty: number
  status: TopicStatus
  locked: boolean
  next: boolean
  due: boolean
  side: "left" | "right"
}

// Handles only hold the lines; nothing is connected by hand here.
const HIDDEN = "pointer-events-none opacity-0"

function ModuleNode({ data }: NodeProps<Node<ModuleData, "module">>) {
  return (
    <div className="flex h-full w-full flex-col justify-center gap-1 rounded-xl border-2 border-primary/50 bg-card px-4 text-card-foreground shadow-sm">
      <Handle
        type="target"
        position={Position.Top}
        id="in"
        className={HIDDEN}
      />
      <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        Module {data.number} · {data.done}/{data.total}
      </p>
      <p className="line-clamp-2 text-sm leading-tight font-semibold">
        {data.title}
      </p>
      <Meter
        value={data.done}
        max={data.total}
        label={`${data.title} progress`}
        className="h-1"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="next"
        className={HIDDEN}
      />
      <Handle
        type="source"
        position={Position.Left}
        id="left"
        className={HIDDEN}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        className={HIDDEN}
      />
    </div>
  )
}

function TopicNode({ data }: NodeProps<Node<TopicData, "topic">>) {
  return (
    <button
      type="button"
      aria-label={`Topic ${data.number}: ${data.title}`}
      className={cn(
        "flex h-full w-full cursor-pointer items-center gap-2.5 rounded-lg border bg-card px-3 text-left text-card-foreground shadow-xs transition-colors hover:border-primary",
        // Solid, so the line running behind the boxes on a phone does not show through.
        data.status === "done" &&
          "border-primary/40 bg-[color-mix(in_oklch,var(--primary)_6%,var(--card))]",
        data.status === "learning" && "border-chart-3",
        data.locked &&
          data.status === "todo" &&
          "border-dashed text-muted-foreground",
        data.next && "ring-2 ring-primary/60"
      )}
    >
      <Handle
        type="target"
        position={data.side === "left" ? Position.Right : Position.Left}
        id="in"
        className={HIDDEN}
      />
      <StatusIcon status={data.status} locked={data.locked} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[13px] leading-tight font-medium">
          {data.title}
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
          {data.number} · {duration(data.minutes)} ·{" "}
          {DIFFICULTY_LABEL[data.difficulty - 1]}
          {data.due ? " · review due" : data.next ? " · up next" : ""}
        </span>
      </span>
    </button>
  )
}

const nodeTypes = { module: ModuleNode, topic: TopicNode }

const LINE = "color-mix(in oklch, var(--muted-foreground) 35%, transparent)"

/** A phone's width, where two columns of topics would be too small to read. */
const NARROW = "(max-width: 639px)"
const subscribeNarrow = (onChange: () => void) => {
  const query = window.matchMedia(NARROW)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

/** What the map shows first. The rest is a drag away. */
function firstViews(plan: LearningPlan) {
  const upNext = nextTopics(plan, 1)[0]
  const at = Math.max(
    0,
    plan.modules.findIndex((module) => module.id === upNext?.moduleId)
  )
  const topicsOf = (modules: LearningPlan["modules"]) =>
    plan.topics.filter((topic) =>
      modules.some((module) => module.id === topic.moduleId)
    )
  const view = (items: { id: string }[], minZoom: number) => ({
    nodes: items.map(({ id }) => ({ id })),
    maxZoom: 1,
    minZoom,
    padding: 0.05,
  })

  // Wide: the module being studied and the one after it (before it, for the last).
  const first = Math.max(0, Math.min(at, plan.modules.length - 2))
  const pair = plan.modules.slice(first, first + 2)
  // Narrow: the module's name and first topics; further down a long module, the topics around the next one.
  const current = plan.modules.slice(at, at + 1)
  const topics = topicsOf(current)
  const next = topics.findIndex((topic) => topic.id === upNext?.id)
  const near =
    next < 4
      ? [...current, ...topics.slice(0, 4)]
      : topics.slice(next - 2, next + 2)

  return {
    wide: view([...pair, ...topicsOf(pair)], 0.45),
    narrow: view(near, 0.8),
  }
}

/** The whole roadmap as a picture: modules down the middle, their topics on both sides (under them on a phone). */
export function RoadmapMap({
  plan,
  today,
  onOpen,
}: {
  plan: LearningPlan
  today: string
  onOpen: (topicId: string) => void
}) {
  const isClient = useIsClient()
  const { resolvedTheme } = useTheme()
  const byId = new Map(plan.topics.map((topic) => [topic.id, topic]))
  const numbers = topicNumbers(plan)
  const upNext = nextTopics(plan, 1)[0]
  const narrow = useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(NARROW).matches,
    () => false
  )
  // Worked out once: the map does not jump as topics are ticked off.
  const [views] = useState(() => firstViews(plan))

  const nodes: Node[] = layoutRoadmap(plan, { narrow }).map((item) => {
    const size = NODE_SIZE[item.kind]
    const shared = {
      id: item.id,
      position: { x: item.x, y: item.y },
      width: size.width,
      height: size.height,
    }
    if (item.kind === "module") {
      const topics = plan.topics.filter((topic) => topic.moduleId === item.id)
      const index = plan.modules.findIndex((module) => module.id === item.id)
      return {
        ...shared,
        type: "module",
        data: {
          number: index + 1,
          title: plan.modules[index].title,
          done: topics.filter((topic) => topic.status === "done").length,
          total: topics.length,
        } satisfies ModuleData,
      }
    }
    const topic = byId.get(item.id)!
    return {
      ...shared,
      type: "topic",
      data: {
        number: numbers.get(topic.id) ?? "",
        title: topic.title,
        minutes: topic.minutes,
        difficulty: topic.difficulty,
        status: topic.status,
        locked: isLocked(topic, byId),
        next: topic.id === upNext?.id,
        due: Boolean(
          today &&
          topic.status === "done" &&
          topic.review &&
          topic.review.due <= today
        ),
        side: item.side ?? "left",
      } satisfies TopicData,
    }
  })

  const edges: Edge[] = [
    ...plan.modules.slice(1).map((module, index) => ({
      id: `spine-${module.id}`,
      source: plan.modules[index].id,
      sourceHandle: "next",
      target: module.id,
      targetHandle: "in",
      type: "straight",
      style: { stroke: LINE, strokeWidth: 2 },
    })),
    // In one column a topic sits under its module, so it needs no line of its own.
    ...nodes
      .filter((node) => !narrow && node.type === "topic")
      .map((node) => ({
        id: `branch-${node.id}`,
        source: byId.get(node.id)!.moduleId,
        sourceHandle: (node.data as TopicData).side,
        target: node.id,
        targetHandle: "in",
        style: { stroke: LINE },
      })),
  ]

  return (
    <div className="space-y-2">
      <div className="relative h-[min(70vh,720px)] min-h-[440px] overflow-hidden rounded-xl border bg-muted/20">
        {isClient ? (
          <ReactFlow
            // A new layout starts from its own first view.
            key={narrow ? "narrow" : "wide"}
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            nodesDraggable={false}
            nodesConnectable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            elementsSelectable={false}
            deleteKeyCode={null}
            zoomOnScroll={false}
            zoomOnDoubleClick={false}
            preventScrolling={false}
            minZoom={0.2}
            maxZoom={1.5}
            fitView
            fitViewOptions={narrow ? views.narrow : views.wide}
            colorMode={resolvedTheme === "dark" ? "dark" : "light"}
            onNodeClick={(_, node) => node.type === "topic" && onOpen(node.id)}
          >
            <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
            <Controls showInteractive={false} />
          </ReactFlow>
        ) : (
          <Skeleton className="size-full rounded-none" />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <StatusIcon status="done" className="size-3.5" /> Done
        </span>
        <span className="flex items-center gap-1.5">
          <StatusIcon status="learning" className="size-3.5" /> Learning
        </span>
        <span className="flex items-center gap-1.5">
          <StatusIcon status="todo" className="size-3.5" /> To learn
        </span>
        <span className="flex items-center gap-1.5">
          <StatusIcon status="todo" locked className="size-3.5" /> Builds on a
          topic you haven&apos;t finished
        </span>
        <span className="ml-auto">
          Drag to move, use the buttons to zoom, click a topic to learn it.
        </span>
      </div>
    </div>
  )
}
