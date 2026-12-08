import type { Edge, Node } from "@xyflow/react"

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** JSON with every object's keys in order, so equal data always gives equal text. The database reorders keys. */
const stableJson = (value: unknown) => JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
        ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => byText(a, b)))
        : item)

/**
 * What saving the workflow would store, as text: each node's type, place and settings, and each
 * connection. Selecting, dragging and measuring nodes doesn't change it, and neither do the ids
 * the server gives connections, so the canvas and the saved workflow have the same key exactly
 * when there is nothing to save.
 */
export function graphKey(nodes: Node[], edges: Edge[]) {
    return stableJson({
        nodes: nodes
            .map(({ id, type, position, data }) => ({ id, type: type ?? null, x: position.x, y: position.y, data: data ?? {} }))
            .sort((a, b) => byText(a.id, b.id)),
        // Saving stores a missing handle as "main", so both count as the same connection.
        edges: edges
            .map((edge) => `${edge.source}:${edge.sourceHandle || "main"}>${edge.target}:${edge.targetHandle || "main"}`)
            .sort(byText),
    })
}
