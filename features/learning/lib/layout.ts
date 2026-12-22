import type { LearningPlan } from "../types"

/**
 * Where the boxes of the roadmap picture go: the modules down the middle, one below the other, and each module's
 * topics in a column on either side of it. On a narrow screen (a phone) it is all one column, each module's topics
 * under it. Pure.
 */

export const NODE_SIZE = {
  module: { width: 240, height: 84 },
  topic: { width: 236, height: 66 },
} as const

const TOPIC_GAP = 12
const BRANCH_GAP = 84
const BLOCK_GAP = 72

export type MapNode = {
  id: string
  kind: "module" | "topic"
  moduleId: string
  x: number
  y: number
  /** For a topic: which side of its module it is on. */
  side?: "left" | "right"
}

export function layoutRoadmap(
  plan: Pick<LearningPlan, "modules" | "topics">,
  { narrow = false }: { narrow?: boolean } = {}
): MapNode[] {
  const nodes: MapNode[] = []
  const { module: box, topic: card } = NODE_SIZE
  const column = {
    left: -box.width / 2 - BRANCH_GAP - card.width,
    right: box.width / 2 + BRANCH_GAP,
  }
  const stack = (count: number) =>
    count ? count * card.height + (count - 1) * TOPIC_GAP : 0

  let top = 0
  for (const section of plan.modules) {
    const topics = plan.topics.filter((topic) => topic.moduleId === section.id)
    if (narrow) {
      nodes.push({
        id: section.id,
        kind: "module",
        moduleId: section.id,
        x: -box.width / 2,
        y: top,
      })
      const start = top + box.height + TOPIC_GAP * 2
      topics.forEach((topic, index) =>
        nodes.push({
          id: topic.id,
          kind: "topic",
          moduleId: section.id,
          x: -card.width / 2,
          y: start + index * (card.height + TOPIC_GAP),
        })
      )
      top = start + stack(topics.length) + BLOCK_GAP / 2
      continue
    }
    const half = Math.ceil(topics.length / 2)
    const sides = { left: topics.slice(0, half), right: topics.slice(half) }
    const height = Math.max(box.height, stack(half))
    nodes.push({
      id: section.id,
      kind: "module",
      moduleId: section.id,
      x: -box.width / 2,
      y: top + (height - box.height) / 2,
    })
    for (const side of ["left", "right"] as const) {
      const list = sides[side]
      const start = top + (height - stack(list.length)) / 2
      list.forEach((topic, index) =>
        nodes.push({
          id: topic.id,
          kind: "topic",
          moduleId: section.id,
          x: column[side],
          y: start + index * (card.height + TOPIC_GAP),
          side,
        })
      )
    }
    top += height + BLOCK_GAP
  }
  return nodes
}
