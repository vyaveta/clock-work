import type { Edge, Node } from "@xyflow/react"
import { isTriggerNode } from "@/components/layout/node-catalog"
import { APPROVAL_OUTPUTS } from "@/features/executions/components/approval/config"
import { LOOP_OUTPUTS } from "@/features/executions/components/for-each/config"
import { BRANCH_OUTPUTS } from "@/features/executions/components/if-else/config"
import { createDefaultSchedulerConfig } from "@/features/triggers/scheduler-trigger/schedule-utils"
import { NodeType } from "@/lib/generated/prisma/enums"
import { ERROR_OUTPUT } from "@/lib/workflow-variables"

/**
 * Adding and connecting steps in code, for whoever does it without a mouse (Pika does, see
 * features/pika). It follows the canvas's own rules: one manual trigger, a trigger has nothing
 * before it, and the empty canvas's placeholder goes once there is a real step.
 */

export type Canvas = { nodes: Node[]; edges: Edge[] }

export type NewStep = { type: NodeType; data?: Record<string, unknown> }

/** Room between steps in a row and between rows. Multiples of 16, the grid the canvas snaps to. */
export const STEP_GAP_X = 208
export const STEP_GAP_Y = 160

const MAIN_OUTPUT = "source-1"
const INPUT = "target-1"

const NAMED_OUTPUTS: Partial<Record<string, readonly string[]>> = {
    [NodeType.IF_ELSE]: BRANCH_OUTPUTS,
    [NodeType.FOR_EACH]: LOOP_OUTPUTS,
    [NodeType.APPROVAL]: APPROVAL_OUTPUTS,
}

/** Where a step's connections start: its named outputs (True and False, say), or the usual single one. */
export const outputsOf = (type: string | undefined): readonly string[] => NAMED_OUTPUTS[type ?? ""] ?? [MAIN_OUTPUT]

const isReal = (node: Node) => node.type !== NodeType.INITIAL

/** Connections of the normal flow; the red "on error" ones are a side path. */
const flowEdges = (edges: Edge[]) => edges.filter((edge) => edge.sourceHandle !== ERROR_OUTPUT)

/** The steps nothing follows yet, which is where the next one would go. */
export function openEnds({ nodes, edges }: Canvas) {
    const followed = new Set(flowEdges(edges).map((edge) => edge.source))
    return nodes.filter((node) => isReal(node) && !followed.has(node.id))
}

/** The first steps of every chain: after a trigger, or with nothing before them yet. */
function chainStarts({ nodes, edges }: Canvas) {
    const triggers = new Set(nodes.filter((node) => isTriggerNode(node.type)).map((node) => node.id))
    const reached = new Set(edges.filter((edge) => !triggers.has(edge.source)).map((edge) => edge.target))
    return nodes.filter((node) => isReal(node) && !triggers.has(node.id) && !reached.has(node.id))
}

/** A free named output if there is one, otherwise the first. */
function freeOutput(node: Node, edges: Edge[]) {
    const outputs = outputsOf(node.type)
    const used = new Set(edges.filter((edge) => edge.source === node.id).map((edge) => edge.sourceHandle))
    return outputs.find((output) => !used.has(output)) ?? outputs[0]
}

const edgeBetween = (from: Node, to: Node, edges: Edge[], output?: string | null): Edge => {
    const sourceHandle = output ?? freeOutput(from, edges)
    return { id: `${from.id}-${sourceHandle}-${to.id}`, source: from.id, target: to.id, sourceHandle, targetHandle: INPUT }
}

/** The steps that come after this one, and itself. */
function downstream(id: string, edges: Edge[]) {
    const found = new Set([id])
    for (const each of found) {
        for (const edge of edges) if (edge.source === each) found.add(edge.target)
    }
    return found
}

const overlaps = (nodes: Node[], { x, y }: { x: number; y: number }) =>
    nodes.some((node) => Math.abs(node.position.x - x) < STEP_GAP_X * 0.6 && Math.abs(node.position.y - y) < STEP_GAP_Y * 0.6)

/** The nearest free place, looking downwards from the one that was wanted. */
function freeSpot(nodes: Node[], wanted: { x: number; y: number }) {
    const spot = { ...wanted }
    while (overlaps(nodes, spot)) spot.y += STEP_GAP_Y
    return spot
}

const startingData = (step: NewStep): Record<string, unknown> =>
    step.type === NodeType.SCHEDULE_TRIGGER ? { schedule: createDefaultSchedulerConfig(), ...step.data } : { ...step.data }

export type Placed = Canvas & {
    added: Node[]
    /** The step already on the canvas that the first new one was connected to. */
    after: Node | null
    /** Steps left out because a workflow may only have one of them. */
    skipped: NodeType[]
}

type Where = {
    newId: () => string
    /** A step to put them after. What followed it then follows the last new one. */
    after?: string
    /** A step to put them before. With `after` as well, they go between those two. */
    before?: string
}

/**
 * Adds steps in a row, each connected to the one before it: where it was asked for, or after the only step
 * nothing follows yet. When there are several of those it isn't clear which is meant, so the new steps are
 * put on their own row, connected to each other only.
 */
export function addSteps(canvas: Canvas, steps: NewStep[], where: Where): Placed {
    let nodes = canvas.nodes.filter(isReal)
    const kept = new Set(nodes.map((node) => node.id))
    let edges = canvas.edges.filter((edge) => kept.has(edge.source) && kept.has(edge.target))

    const ends = openEnds({ nodes, edges })
    const target = nodes.find((node) => node.id === where.before && !isTriggerNode(node.type)) ?? null
    const wanted = nodes.find((node) => node.id === where.after) ?? null
    const anchor = wanted ?? (!target && ends.length === 1 ? ends[0] : null)

    // The connections the new steps come in between. One with several outputs keeps those it has.
    const cut = flowEdges(edges).filter((edge) =>
        target
            ? edge.target === target.id && (!wanted || edge.source === wanted.id)
            : wanted && edge.source === wanted.id && outputsOf(wanted.type).length === 1
    )
    const follows = [...new Set([...cut.map((edge) => edge.target), ...(target ? [target.id] : [])])]

    const added: Node[] = []
    const row: Node[] = []
    const skipped: NodeType[] = []
    const add = (step: NewStep, position: { x: number; y: number }) => {
        const node: Node = { id: where.newId(), type: step.type, position, data: startingData(step) }
        nodes.push(node)
        added.push(node)
        return node
    }

    // A trigger goes in front of the chain, if there is only one. Followed by other steps it starts a row of its own.
    const wantedTrigger = steps.find((step) => isTriggerNode(step.type))
    const others = steps.filter((step) => !isTriggerNode(step.type))
    let start: Node | null = null
    if (wantedTrigger) {
        if (wantedTrigger.type === NodeType.MANUAL_TRIGGER && nodes.some((node) => node.type === NodeType.MANUAL_TRIGGER)) {
            skipped.push(wantedTrigger.type)
        } else {
            const chains = chainStarts({ nodes, edges })
            const waiting = !nodes.some((node) => isTriggerNode(node.type))
            const chain = chains.length === 1 && (waiting || !others.length) ? chains[0] : null
            const lowest = Math.max(...nodes.map((node) => node.position.y))
            const leftmost = Math.min(...nodes.map((node) => node.position.x))
            start = add(
                wantedTrigger,
                chain
                    ? freeSpot(nodes, { x: chain.position.x - STEP_GAP_X, y: chain.position.y })
                    : nodes.length ? { x: leftmost, y: lowest + STEP_GAP_Y } : { x: 0, y: 0 }
            )
            if (chain) {
                edges.push(edgeBetween(start, chain, edges))
                start = null
            }
        }
    }

    const from = start ?? anchor ?? nodes.find((node) => node.id === cut[0]?.source) ?? null
    if (others.length) {
        const next = start ? null : nodes.find((node) => node.id === follows[0])
        if (next) {
            // Make room: everything from there on moves to the right.
            const left = from ? from.position.x : next.position.x - STEP_GAP_X
            const room = left + (others.length + 1) * STEP_GAP_X - next.position.x
            const moving = new Set(follows.flatMap((id) => [...downstream(id, edges)]))
            if (from && room > 0) {
                nodes = nodes.map((node) =>
                    moving.has(node.id) && node.id !== from.id
                        ? { ...node, position: { x: node.position.x + room, y: node.position.y } }
                        : node
                )
            }
        }
        const lowest = Math.max(...nodes.map((node) => node.position.y))
        const leftmost = Math.min(...nodes.map((node) => node.position.x))
        const first = from
            ? { x: from.position.x + STEP_GAP_X, y: from.position.y }
            : next
                ? { x: next.position.x - others.length * STEP_GAP_X, y: next.position.y }
                : nodes.length ? { x: leftmost, y: lowest + STEP_GAP_Y } : { x: 0, y: 0 }
        let spot = freeSpot(nodes, first)
        for (const step of others) {
            row.push(add(step, spot))
            spot = freeSpot(nodes, { x: spot.x + STEP_GAP_X, y: spot.y })
        }
    }

    if (row.length) {
        const between = start ? [] : cut
        const last = row.at(-1)!
        edges = edges.filter((edge) => !between.includes(edge))
        for (const edge of between) edges.push({ ...edge, id: `${edge.source}-${edge.sourceHandle}-${row[0].id}`, target: row[0].id })
        if (from && !between.some((edge) => edge.source === from.id)) edges.push(edgeBetween(from, row[0], edges))
        row.slice(1).forEach((node, index) => edges.push(edgeBetween(row[index], node, edges)))
        if (!start) for (const id of follows) edges.push(edgeBetween(last, nodes.find((node) => node.id === id)!, edges, outputsOf(last.type)[0]))
    }

    return { nodes: nodes.length ? nodes : canvas.nodes, edges, added, after: row.length && from !== start ? from : null, skipped }
}

export type Connected = { edges: Edge[] } | { problem: string }

/** Connects two steps already on the canvas, or says why they can't be. */
export function connectSteps({ nodes, edges }: Canvas, fromId: string, toId: string, output?: string): Connected {
    const from = nodes.find((node) => node.id === fromId)
    const to = nodes.find((node) => node.id === toId)
    if (!from || !to) return { problem: "One of those steps isn't on the canvas." }
    if (from.id === to.id) return { problem: "A step can't be connected to itself." }
    if (isTriggerNode(to.type)) return { problem: "A trigger starts the workflow, so nothing can lead into it." }
    if (edges.some((edge) => edge.source === from.id && edge.target === to.id && (!output || edge.sourceHandle === output))) {
        return { problem: "Those two are already connected." }
    }

    // Following the connections from the second step must never come back to the first.
    const next = [to.id]
    const seen = new Set<string>()
    while (next.length) {
        const id = next.pop()!
        if (id === from.id) return { problem: "That would send the workflow round in a circle." }
        if (seen.has(id)) continue
        seen.add(id)
        next.push(...edges.filter((edge) => edge.source === id).map((edge) => edge.target))
    }
    return { edges: [...edges, edgeBetween(from, to, edges, output)] }
}
