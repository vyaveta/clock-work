import type { Edge } from "@xyflow/react"
import { ERROR_OUTPUT } from "@/lib/workflow-variables"
import { BRANCH_OUTPUTS } from "@/features/executions/components/if-else/config"
import { ErrorEdge } from "../components/error-edge"
import { BranchEdge } from "../components/branch-edge"

export const edgeTypes = { error: ErrorEdge, branch: BranchEdge }

const isBranch = (handle: string | null | undefined) => BRANCH_OUTPUTS.some((output) => output === handle)

/** Error paths and If/Else branches use their own edges, so they read differently from the normal flow. */
export const withEdgeTypes = (edges: Edge[]) => edges.map((edge) => edge.sourceHandle === ERROR_OUTPUT
    ? { ...edge, type: "error" }
    : isBranch(edge.sourceHandle) ? { ...edge, type: "branch" } : edge)
