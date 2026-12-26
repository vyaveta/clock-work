"use client"

import { useMemo, useState } from "react"
import {
  CloudIcon,
  EllipsisIcon,
  FileCodeIcon,
  FileQuestionIcon,
  FolderIcon,
} from "lucide-react"
import { useCodebase } from "../hooks/use-codebase"
import { useNarrow } from "../hooks/use-narrow"
import { placeRows, type Size } from "../lib/layout"
import { mapOf, type MapBox } from "../lib/map"
import { isRest, sizeOf } from "../lib/parts"
import { counted } from "../lib/say"
import { pickedKey, pickedOf } from "../lib/targets"
import { boxNode, Diagram, edgesFor, standingOf, type Box } from "./diagram"

const SIZES = {
  wide: { part: { width: 212, height: 80 }, side: { width: 160, height: 40 } },
  narrow: {
    part: { width: 164, height: 84 },
    side: { width: 150, height: 40 },
  },
}

/** The folders and files of a codebase with what uses what, and the services around them. */
export function MapDiagram() {
  const { graph, notes, overview, level, parts, within, picked, pick, nameOf } =
    useCodebase()
  const isNarrow = useNarrow()
  const [opened, setOpened] = useState<Set<"services" | "missing">>(new Set())

  /** Where everything is. It stays there whatever is picked. */
  const { model, rects } = useMemo(() => {
    const model = mapOf(graph, parts, {
      across: isNarrow ? 2 : 4,
      all: opened,
    })
    const own = SIZES[isNarrow ? "narrow" : "wide"]
    const sizes = new Map(
      model.rows
        .flat()
        .map(({ key, kind }): [string, Size] => [
          key,
          { id: key, ...(kind === "part" ? own.part : own.side) },
        ])
    )
    const { places } = placeRows(
      model.rows.map((row) => row.map(({ key }) => key)),
      sizes,
      isNarrow ? { x: 16, y: 52 } : { x: 36, y: 66 }
    )
    return {
      model,
      rects: new Map(
        [...places].map(([key, place]) => [
          key,
          { ...place, ...sizes.get(key)! },
        ])
      ),
    }
  }, [graph, parts, isNarrow, opened])

  const key = picked && pickedKey(picked)
  // What is picked can be somewhere else, like a function.
  const on = key !== null && rects.has(key) ? key : null
  const labels = useMemo(
    () =>
      new Map(
        overview?.links.map(({ from, to, label }) => [
          `part:${from} part:${to}`,
          label,
        ])
      ),
    [overview]
  )
  const lines = useMemo(() => {
    const strong = new Set(model.lines.map(({ from, to }) => `${from} ${to}`))
    return model.all
      .filter(
        ({ from, to }) =>
          from === on || to === on || strong.has(`${from} ${to}`)
      )
      .map((line) => ({
        ...line,
        label: labels.get(`${line.from} ${line.to}`),
      }))
  }, [model, on, labels])

  const explained = new Set(
    notes.filter((note) => note.level === level).map(({ target }) => target)
  )
  const boxOf = (box: MapBox): Box => {
    const standing = standingOf(box.key, on, model.all)
    switch (box.kind) {
      case "part": {
        const { part } = box
        const isFile = !isRest(part.id) && !part.id.endsWith("/")
        const title = nameOf(part.id)
        const size = sizeOf(graph, part)
        return {
          title,
          under: title === part.name ? size : `${part.name} · ${size}`,
          icon: isFile ? FileCodeIcon : FolderIcon,
          isExplained: explained.has(box.key),
          standing,
          label: `${title}, ${size}`,
        }
      }
      case "service":
        return {
          title: box.outside.name,
          icon: CloudIcon,
          tone: "quiet",
          standing,
          label: `${box.outside.name}, a service`,
        }
      case "missing":
        return {
          title: box.outside.name,
          icon: FileQuestionIcon,
          tone: "missing",
          standing,
          label: `${box.outside.name}, not included`,
        }
      case "more":
        return {
          title:
            box.of === "services"
              ? `${counted(box.count, "more service")}`
              : `${box.count} more not included`,
          icon: EllipsisIcon,
          tone: box.of === "services" ? "quiet" : "missing",
          standing: null,
          label: `Show ${box.count} more`,
        }
    }
  }

  // On a phone all of it would be too small to read, so it begins at the top.
  const top = model.rows
    .slice(0, 3)
    .flat()
    .map(({ key: id }) => ({ id }))
  return (
    <Diagram
      name={`${within} ${isNarrow} ${[...opened].join()}`}
      label={`How ${within ? `the inside of ${nameOf(within)}` : "it"} fits together`}
      nodes={model.rows
        .flat()
        .map((box) => boxNode(box.key, rects.get(box.key)!, boxOf(box)))}
      edges={edgesFor(lines, rects, on)}
      fit={isNarrow ? { nodes: top, minZoom: 0.7 } : { minZoom: 0.45 }}
      onPress={(id) => {
        if (id === "more:services" || id === "more:missing")
          setOpened(
            new Set([
              ...opened,
              id === "more:services" ? "services" : "missing",
            ])
          )
        else pick(pickedOf(id))
      }}
      onClear={() => pick(null)}
    />
  )
}
