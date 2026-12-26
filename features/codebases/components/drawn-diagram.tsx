"use client"

import { useMemo } from "react"
import {
  BoxIcon,
  CloudIcon,
  DatabaseIcon,
  UserIcon,
  type LucideIcon,
} from "lucide-react"
import { useCodebase } from "../hooks/use-codebase"
import { useNarrow } from "../hooks/use-narrow"
import { placeRows, rowsOf } from "../lib/layout"
import type { BoxKind, Drawn } from "../lib/overview"
import { boxNode, Diagram, edgesFor, standingOf } from "./diagram"

const KINDS: Record<BoxKind, { icon: LucideIcon; isQuiet: boolean }> = {
  person: { icon: UserIcon, isQuiet: true },
  part: { icon: BoxIcon, isQuiet: false },
  store: { icon: DatabaseIcon, isQuiet: false },
  outside: { icon: CloudIcon, isQuiet: true },
}

/** What an AI drew from a readme. There is no code to compare it with, and the page says so. */
export function DrawnDiagram({ drawn }: { drawn: Drawn }) {
  const { picked, pick } = useCodebase()
  const isNarrow = useNarrow()
  const { rects, lines } = useMemo(() => {
    const size = isNarrow
      ? { width: 164, height: 78 }
      : { width: 204, height: 78 }
    const lines = drawn.links.map((link) => ({ ...link, weight: 1 }))
    const { places } = placeRows(
      rowsOf(
        drawn.boxes.map(({ id }) => id),
        lines,
        isNarrow ? 2 : 4
      ),
      new Map(drawn.boxes.map(({ id }) => [id, { id, ...size }])),
      isNarrow ? { x: 16, y: 64 } : { x: 44, y: 84 }
    )
    return {
      lines,
      rects: new Map(
        [...places].map(([id, place]) => [id, { ...place, ...size }])
      ),
    }
  }, [drawn, isNarrow])
  const on =
    picked?.kind === "box"
      ? (drawn.boxes.find(({ name }) => name === picked.name)?.id ?? null)
      : null
  return (
    <Diagram
      name={`drawn ${isNarrow}`}
      label="How it fits together, as the readme describes it"
      nodes={drawn.boxes.map(({ id, name, about, kind }) => {
        const { icon, isQuiet } = KINDS[kind] ?? KINDS.part
        return boxNode(id, rects.get(id)!, {
          title: name,
          under: about,
          icon,
          ...(isQuiet ? { tone: "quiet" as const } : {}),
          standing: standingOf(id, on, lines),
          label: name,
        })
      })}
      edges={edgesFor(lines, rects, on, lines.length <= 14)}
      fit={{ minZoom: isNarrow ? 0.6 : 0.45 }}
      onPress={(id) =>
        pick({
          kind: "box",
          name: drawn.boxes.find((box) => box.id === id)!.name,
        })
      }
      onClear={() => pick(null)}
    />
  )
}
