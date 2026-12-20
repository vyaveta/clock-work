"use client"

import { useParams } from "next/navigation"
import type { LoopProgress } from "@/features/executions/components/for-each/config"
import { useLiveRun } from "./use-workflow-runs"

/**
 * How far a For each step has got, while it runs: the run the editor's console already keeps up to date, read
 * from what it cached. It never asks for anything itself, so a canvas with several loops makes no more requests.
 * Null when this step isn't running, when the canvas isn't an editor (a read-only preview has no run to follow),
 * or when the console hasn't read the run yet.
 */
export function useLoopProgress(nodeId: string): LoopProgress | null {
    const params = useParams<{ workflow_id?: string }>()
    const workflowId = typeof params?.workflow_id === "string" ? params.workflow_id : ""
    const { run } = useLiveRun(workflowId, { watch: false })
    if (run?.status !== "RUNNING") return null
    const step = run.steps.find((candidate) => candidate.nodeId === nodeId)
    if (!step || step.status !== "running" || !step.loop) return null
    return step.loop
}
