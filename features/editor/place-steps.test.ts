import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Edge, Node } from "@xyflow/react"
import type { NodeType } from "@/lib/generated/prisma/enums"
import { addSteps, connectSteps, STEP_GAP_X, type Canvas } from "./lib/place-steps"

const step = (id: string, type: string, x = 0, y = 0): Node => ({ id, type, position: { x, y }, data: {} })
const line = (source: string, target: string, sourceHandle = "source-1"): Edge => ({
    id: `${source}-${target}`,
    source,
    target,
    sourceHandle,
    targetHandle: "target-1",
})

const add = (canvas: Canvas, types: string[], where: { after?: string; before?: string } = {}) => {
    let count = 0
    return addSteps(
        canvas,
        types.map((type) => ({ type: type as NodeType })),
        { newId: () => `new${++count}`, ...where }
    )
}

/** "a>new1 new1>b", with the output when it isn't the usual one. */
const links = ({ edges }: { edges: Edge[] }) =>
    edges
        .map((edge) => `${edge.source}${edge.sourceHandle === "source-1" ? "" : `.${edge.sourceHandle}`}>${edge.target}`)
        .sort()
        .join(" ")

const empty: Canvas = { nodes: [step("i", "INITIAL")], edges: [] }
const chain: Canvas = {
    nodes: [step("t", "MANUAL_TRIGGER"), step("d", "DELAY", STEP_GAP_X), step("g", "GMAIL_SEND", STEP_GAP_X * 2)],
    edges: [line("t", "d"), line("d", "g")],
}

const noOverlap = ({ nodes }: Canvas) => {
    const places = nodes.map((node) => `${node.position.x},${node.position.y}`)
    assert.equal(new Set(places).size, places.length, places.join(" "))
}

describe("adding steps to the canvas", () => {
    it("replaces the empty canvas's placeholder and connects them in a row", () => {
        const placed = add(empty, ["SCHEDULE_TRIGGER", "DELAY", "GMAIL_SEND"])
        assert.deepEqual(placed.nodes.map((node) => node.type), ["SCHEDULE_TRIGGER", "DELAY", "GMAIL_SEND"])
        assert.equal(links(placed), "new1>new2 new2>new3")
        assert.ok(placed.nodes[0].data.schedule)
        noOverlap(placed)
    })

    it("goes after the only step nothing follows", () => {
        const placed = add(chain, ["SLACK_MESSAGE"])
        assert.equal(links(placed), "d>g g>new1 t>d")
        assert.equal(placed.after?.id, "g")
        noOverlap(placed)
    })

    it("goes between a step and what follows it", () => {
        const placed = add(chain, ["SLACK_MESSAGE", "CODE"], { after: "d" })
        assert.equal(links(placed), "d>new1 new1>new2 new2>g t>d")
        // Gmail moved along to make room.
        assert.equal(placed.nodes.find((node) => node.id === "g")?.position.x, STEP_GAP_X * 4)
        noOverlap(placed)
    })

    it("goes before a step, or between two", () => {
        assert.equal(links(add(chain, ["CODE"], { before: "g" })), "d>new1 new1>g t>d")
        const joined: Canvas = { nodes: [...chain.nodes, step("s", "SLACK_MESSAGE", 0, 160)], edges: [...chain.edges, line("s", "g")] }
        assert.equal(links(add(joined, ["CODE"], { before: "g" })), "d>new1 new1>g s>new1 t>d")
        assert.equal(links(add(joined, ["CODE"], { after: "d", before: "g" })), "d>new1 new1>g s>g t>d")
        assert.equal(links(add({ nodes: [step("g", "GMAIL_SEND")], edges: [] }, ["CODE"], { before: "g" })), "new1>g")
    })

    it("uses the free output of a step that has several", () => {
        const branch: Canvas = {
            nodes: [step("t", "MANUAL_TRIGGER"), step("c", "IF_ELSE", 208), step("g", "GMAIL_SEND", 416)],
            edges: [line("t", "c"), line("c", "g", "true")],
        }
        const placed = add(branch, ["SLACK_MESSAGE"], { after: "c" })
        assert.equal(links(placed), "c.false>new1 c.true>g t>c")
        noOverlap(placed)
        assert.equal(links(add(chain, ["IF_ELSE"], { after: "d" })), "d>new1 new1.true>g t>d")
    })

    it("keeps new steps apart when it isn't clear where they go", () => {
        const two: Canvas = { nodes: [...chain.nodes, step("s", "SLACK_MESSAGE", 0, 160)], edges: chain.edges }
        assert.equal(links(add(two, ["CODE", "DELAY"])), "d>g new1>new2 t>d")
    })

    it("lets a second trigger start the same chain, and allows one manual trigger", () => {
        const placed = add(chain, ["SCHEDULE_TRIGGER"])
        assert.equal(links(placed), "d>g new1>d t>d")
        noOverlap(placed)
        assert.deepEqual(add(chain, ["MANUAL_TRIGGER"]).skipped, ["MANUAL_TRIGGER"])
        // With steps of its own it starts a separate row.
        assert.equal(links(add(chain, ["WEBHOOK_TRIGGER", "CODE"])), "d>g new1>new2 t>d")
    })

    it("puts a trigger in front of a chain that has none", () => {
        const loose: Canvas = { nodes: [step("d", "DELAY"), step("g", "GMAIL_SEND", 208)], edges: [line("d", "g")] }
        assert.equal(links(add(loose, ["SCHEDULE_TRIGGER"])), "d>g new1>d")
        assert.equal(links(add(loose, ["SCHEDULE_TRIGGER", "CODE"])), "d>g g>new2 new1>d")
    })

    it("leaves the canvas it was given alone", () => {
        const before = JSON.stringify(chain)
        add(chain, ["SLACK_MESSAGE"], { after: "d" })
        add(chain, ["SCHEDULE_TRIGGER"])
        assert.equal(JSON.stringify(chain), before)
    })
})

describe("connecting steps", () => {
    const problem = (from: string, to: string) => (connectSteps(chain, from, to) as { problem?: string }).problem
    it("connects two steps, on the output that was asked for", () => {
        const loose: Canvas = { nodes: [step("c", "IF_ELSE"), step("g", "GMAIL_SEND")], edges: [] }
        assert.equal(links(connectSteps(loose, "c", "g") as { edges: Edge[] }), "c.true>g")
        assert.equal(links(connectSteps(loose, "c", "g", "false") as { edges: Edge[] }), "c.false>g")
    })
    it("says why it can't", () => {
        assert.match(problem("d", "d")!, /itself/)
        assert.match(problem("d", "t")!, /trigger/)
        assert.match(problem("d", "g")!, /already/)
        assert.match(problem("g", "d")!, /circle/)
    })
})
