import type { Edge } from "@xyflow/react"
import { ERROR_OUTPUT } from "@/lib/workflow-variables"
import { BRANCH_OUTPUTS } from "@/features/executions/components/if-else/config"
import { LOOP_OUTPUTS } from "@/features/executions/components/for-each/config"
import { ErrorEdge } from "../components/error-edge"
import { BranchEdge } from "../components/branch-edge"

export const edgeTypes = { error: ErrorEdge, branch: BranchEdge }

/** The named outputs of If/Else (True, False) and For each (Each item, Once complete). */
const NAMED_OUTPUTS: readonly string[] = [...BRANCH_OUTPUTS, ...LOOP_OUTPUTS]

const isNamedOutput = (handle: string | null | undefined) => !!handle && NAMED_OUTPUTS.includes(handle)

/** Error paths and named outputs use their own edges, so they read differently from the normal flow. */
export const withEdgeTypes = (edges: Edge[]) => edges.map((edge) => edge.sourceHandle === ERROR_OUTPUT
    ? { ...edge, type: "error" }
    : isNamedOutput(edge.sourceHandle) ? { ...edge, type: "branch" } : edge)
