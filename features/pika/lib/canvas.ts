/** Between what is said about steps and the canvas they are on. */
import type { Node } from "@xyflow/react"
import type { NewStep } from "@/features/editor/lib/place-steps"
import { createDefaultSchedulerConfig } from "@/features/triggers/scheduler-trigger/schedule-utils"
import type { NodeType } from "@/lib/generated/prisma/enums"
import type { Step, StepSpec } from "./commands"
import { listed, nodeLabel } from "./describe"
import type { Scene } from "./meaning"
import { NODE_CHOICES, pick } from "./names"
import { parseSchedule, parseWait } from "./phrases"
import { readWords } from "./text"

/** Steps with their settings filled in as far as they were said: how long to wait, and when to run. */
export const toNewSteps = (specs: StepSpec[]): NewStep[] =>
  specs.map(({ node, wait, when }) => {
    const type = node as NodeType
    const length = type === "DELAY" ? parseWait(wait) : null
    if (length) return { type, data: length }
    const times = type === "SCHEDULE_TRIGGER" ? parseSchedule(when) : null
    if (times)
      return {
        type,
        data: { schedule: { ...createDefaultSchedulerConfig(), ...times } },
      }
    return { type }
  })

/** A workflow described while an empty one is open is that one, so its steps go there and not into another. */
export const intoBlank = (step: Step, canvas: Scene["canvas"]): Step =>
  step.do === "create_workflow" &&
  step.with.steps?.length &&
  !step.with.name &&
  canvas?.every(({ type }) => type === "INITIAL")
    ? { do: "add_steps", with: { steps: step.with.steps } }
    : step

/** What is left to do with steps that were just added: "Double-click it to set it up". Null when they are ready. */
export function setUpHint(added: Node[]): string | null {
  const left = added.filter(
    ({ type, data }) => type !== "MANUAL_TRIGGER" && !Object.keys(data).length
  )
  if (!left.length) return null
  if (left.length === added.length)
    return `Double-click ${left.length === 1 ? "it" : "each one"} to set it up`
  const names = [...new Set(left.map((node) => nodeLabel(node.type ?? "")))]
  return `Double-click ${listed(names)} to set ${names.length === 1 ? "it" : "them"} up`
}

/**
 * The step on the canvas a name stands for: "Delay", "the gmail step", "GMAIL_SEND". When there are several of that
 * kind, the one furthest along the flow, or the earliest.
 */
export function stepNamed(
  name: string,
  nodes: Node[],
  which: "first" | "last" = "last"
): Node | null {
  const types = new Set(nodes.map((node) => node.type))
  const choices = NODE_CHOICES.filter((choice) => types.has(choice.id))
  const exact = choices.find(
    (choice) =>
      choice.id === name || choice.label.toLowerCase() === name.toLowerCase()
  )
  // "the delay step" is the same as "delay".
  const bare = name.replace(/\b(the|an?|my|this|that|step|node)\b/gi, " ")
  const picked = exact ? null : pick(readWords(bare), choices)
  const type =
    exact?.id ??
    (picked && ("item" in picked ? picked.item.id : picked.between[0].id))
  const found = nodes
    .filter((node) => node.type === type)
    .sort((a, b) => a.position.x - b.position.x)
  return (which === "last" ? found.at(-1) : found[0]) ?? null
}
