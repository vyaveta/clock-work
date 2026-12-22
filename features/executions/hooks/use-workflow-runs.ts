"use client"

import { useCallback, useEffect } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { inferRouterOutputs } from "@trpc/server"
import { useAtom, useSetAtom } from "jotai"
import { toast } from "sonner"
import { useTRPC } from "@/trpc/client"
import type { AppRouter } from "@/trpc/routers/_app"
import { runRequestedAtom } from "@/store/atoms"
import { NODE_STATUS_EVENT } from "./use-node-status"

/**
 * Run history in the workflow editor, read from the same execution history as the Executions
 * page. While a run is going the queries look again every second or two; a node reporting a
 * new status on the canvas (realtime) makes them look again at once.
 */

type Outputs = inferRouterOutputs<AppRouter>["executions"]
export type LiveRun = NonNullable<Outputs["live"]>
export type LiveStep = LiveRun["steps"][number]
export type WorkflowRunItem = Outputs["workflowRuns"]["items"][number]
export type RunDetail = Outputs["detail"]

/** Look every second while a run is going, or was just asked for; otherwise every 10 seconds. */
const ACTIVE_MS = 1_000
const IDLE_MS = 10_000
/** How long to keep looking every second for a run that was just started. Starting takes a moment. */
const START_WINDOW_MS = 30_000

/**
 * The newest run of a workflow. `starting` is true from "Execute workflow" until the new run
 * shows up in the history (or for 30 seconds at most). Only one component should `watch`
 * (poll); others read the same cached result with `watch: false`.
 */
export function useLiveRun(workflowId: string, { watch = true }: { watch?: boolean } = {}) {
    const trpc = useTRPC()
    const [requested, setRequested] = useAtom(runRequestedAtom)
    const query = useQuery(trpc.executions.live.queryOptions({ workflowId }, {
        enabled: watch,
        refetchInterval: (query) => {
            const run = query.state.data
            if (run?.status === "RUNNING") return ACTIVE_MS
            return requested?.workflowId === workflowId && (run?.id ?? null) === requested.after ? ACTIVE_MS : IDLE_MS
        },
    }))

    // Stop waiting for a run that never showed up, e.g. because the trigger turned it down.
    useEffect(() => {
        if (!watch || !requested) return
        const timer = setTimeout(() => setRequested(null), Math.max(0, requested.at + START_WINDOW_MS - Date.now()))
        return () => clearTimeout(timer)
    }, [requested, setRequested, watch])

    const run = query.data
    return {
        run,
        isPending: query.isPending,
        isError: query.isError,
        starting: requested?.workflowId === workflowId && (run?.id ?? null) === requested.after,
    }
}

/** True while a run of this workflow is going, from whatever `useLiveRun` last read. */
export function useRunInProgress(workflowId: string) {
    return useLiveRun(workflowId, { watch: false }).run?.status === "RUNNING"
}

/** Looks again at once when a node on the canvas reports a new status. Mount it once per editor. */
export function useLiveRunUpdates() {
    const trpc = useTRPC()
    const queryClient = useQueryClient()
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined
        // Several nodes can report at once; one look covers them all.
        const refresh = () => {
            clearTimeout(timer)
            timer = setTimeout(() => void queryClient.invalidateQueries(trpc.executions.pathFilter()), 200)
        }
        window.addEventListener(NODE_STATUS_EVENT, refresh)
        return () => {
            clearTimeout(timer)
            window.removeEventListener(NODE_STATUS_EVENT, refresh)
        }
    }, [queryClient, trpc])
}

/**
 * For "Execute workflow": call it before asking for a run, then call what it returns once the
 * run was accepted. The console says "Starting the run…" and looks every second until it shows up.
 */
export function useExpectRun(workflowId: string) {
    const trpc = useTRPC()
    const queryClient = useQueryClient()
    const setRequested = useSetAtom(runRequestedAtom)
    return useCallback(() => {
        // The newest run so far, read first: the new one can show up before the request returns.
        const after = queryClient.getQueryData(trpc.executions.live.queryKey({ workflowId }))?.id ?? null
        return () => {
            setRequested({ workflowId, at: Date.now(), after })
            void queryClient.invalidateQueries(trpc.executions.pathFilter())
        }
    }, [queryClient, setRequested, trpc, workflowId])
}

/** Stops a run that is going, then reads the history again, whether or not that worked. */
export function useStopRun() {
    const trpc = useTRPC()
    const queryClient = useQueryClient()
    return useMutation(trpc.executions.stop.mutationOptions({
        onSuccess: ({ stopped }) => {
            if (stopped) toast.success("Run stopped", { description: "No more steps will start. The one it was on may still finish." })
            else toast.info("That run had already ended.")
        },
        onError: (error) => toast.error(error.message),
        onSettled: () => queryClient.invalidateQueries(trpc.executions.pathFilter()),
    }))
}

/** The latest runs of a workflow, for the run history panel. Fresh each time the panel opens. */
export function useWorkflowRuns(workflowId: string) {
    const trpc = useTRPC()
    return useQuery(trpc.executions.workflowRuns.queryOptions({ workflowId }, {
        refetchOnMount: "always",
        refetchInterval: (query) => (query.state.data?.items.some((run) => run.status === "RUNNING") ? 2_000 : false),
    }))
}

/** One run with every step. */
export function useRunDetail(id: string) {
    const trpc = useTRPC()
    return useQuery(trpc.executions.detail.queryOptions({ id }, {
        refetchInterval: (query) => (query.state.data?.status === "RUNNING" ? 1_500 : false),
    }))
}
