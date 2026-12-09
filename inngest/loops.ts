import { EACH_OUTPUT } from "@/features/executions/components/for-each/config";

/**
 * Which steps belong inside a For each loop.
 *
 * A loop repeats the steps connected to its "Each item" output, and everything those lead to,
 * except what is also reached through its other outputs ("Once complete", or its error path):
 * that part runs once, after the loop. So a step wired to both belongs to the part after.
 */

export type LoopEdge = { fromNodeId: string; toNodeId: string; fromOutput: string };

/** The steps reachable from `starts` by following connections, `starts` included. */
function reach(starts: string[], next: Map<string, string[]>) {
    const seen = new Set<string>();
    const pending = [...starts];
    while (pending.length) {
        const id = pending.pop()!;
        if (seen.has(id)) continue;
        seen.add(id);
        pending.push(...(next.get(id) ?? []));
    }
    return seen;
}

/** For every loop: the ids of the steps it repeats. */
export function loopBodies(loopIds: string[], edges: LoopEdge[]) {
    const next = new Map<string, string[]>();
    for (const edge of edges) next.set(edge.fromNodeId, [...(next.get(edge.fromNodeId) ?? []), edge.toNodeId]);

    const bodies = new Map<string, Set<string>>();
    for (const loopId of loopIds) {
        const own = edges.filter((edge) => edge.fromNodeId === loopId);
        const body = reach(own.filter((edge) => edge.fromOutput === EACH_OUTPUT).map((edge) => edge.toNodeId), next);
        const after = reach(own.filter((edge) => edge.fromOutput !== EACH_OUTPUT).map((edge) => edge.toNodeId), next);
        for (const id of after) body.delete(id);
        body.delete(loopId);
        bodies.set(loopId, body);
    }
    return bodies;
}

/**
 * The loop each step belongs to. For a loop inside a loop's item, a step belongs to the inner one;
 * the inner loop itself, and what follows it, belong to the outer one. Steps in no loop aren't listed.
 */
export function loopOwners(bodies: Map<string, Set<string>>) {
    const owner = new Map<string, string>();
    // Biggest first, so a smaller (inner) loop overwrites the outer one for the steps it holds.
    for (const [loopId, body] of [...bodies].sort((a, b) => b[1].size - a[1].size)) {
        for (const id of body) owner.set(id, loopId);
    }
    return owner;
}
