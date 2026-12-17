import { useDeferredValue } from "react";
import { useRouter } from "next/navigation";
import { useTRPC } from "@/trpc/client";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { WORKFLOW_SAVED_EVENT } from "@/features/editor/lib/workflow-saved";
import { useWorkflowsParams } from "./use-workflows-params";

/**
 * The search, sort and page that the list on screen was loaded for. While newer ones load,
 * this lags behind the URL, so the current list stays up instead of a loading skeleton.
 */
export const useShownWorkflowsParams = () => {
    const [params] = useWorkflowsParams()
    const shown = useDeferredValue(params)
    return { shown, updating: JSON.stringify(shown) !== JSON.stringify(params) }
}

export const useSuspenseWorkflows = () => {
    const trpc = useTRPC()
    const { shown } = useShownWorkflowsParams()
    return useSuspenseQuery(trpc.workflows.getMany.queryOptions(shown))
};


export const useCreateWorkflow = () => {
    const queryClient = useQueryClient()
    const trpc = useTRPC()

    return useMutation(trpc.workflows.create.mutationOptions({
        onSuccess: (data) => {
            toast.success(`Workflow ${data.name} created`)
            queryClient.invalidateQueries(trpc.workflows.getMany.queryOptions({}))
        },
        onError: (error) => {
            toast.error(`Failed to create workflow ${error.message}`)
        }
    }))
}


export const useRemoveWorkflow = () => {
    const queryclient = useQueryClient()
    const trpc = useTRPC()

    return useMutation(trpc.workflows.remove.mutationOptions({
        onSuccess: (data) => {
            toast.success(`Workflow ${data.name} removed`)
            queryclient.invalidateQueries(trpc.workflows.getMany.queryOptions({}))
            queryclient.invalidateQueries(trpc.workflows.getOne.queryFilter({id: data.id}))
        },
        onError: (error) => {
            toast.error(`Failed to remove workflow ${error.message}`)
        }
    }))
}

export const useDuplicateWorkflow = () => {
    const queryClient = useQueryClient()
    const trpc = useTRPC()

    return useMutation(trpc.workflows.duplicate.mutationOptions({
        onSuccess: () => {
            queryClient.invalidateQueries(trpc.workflows.getMany.queryOptions({}))
        },
        onError: (error) => {
            toast.error(`Failed to duplicate workflow ${error.message}`)
        }
    }))
}

export const useSuspenseWorkflow = (id: string) => {
    const trpc = useTRPC()
    return useSuspenseQuery(trpc.workflows.getOne.queryOptions({id}))
}

export const useUpdateWorkflowName = () => {
    const queryClient = useQueryClient()
    const trpc = useTRPC()

    return useMutation(trpc.workflows.updateName.mutationOptions({
        onSuccess: (data) => {
            toast.success(`Workflow ${data.name} updated`)
            queryClient.invalidateQueries(trpc.workflows.getMany.queryOptions({}))
            queryClient.invalidateQueries(trpc.workflows.getOne.queryOptions({
                id: data.id
            }))
        },
        onError: (error) => {
            toast.error(`Failed to update workflow ${error.message}`)
        }
    }))
}

export const useUpdateWorkflow = () => {
    const queryClient = useQueryClient()
    const trpc = useTRPC()

    return useMutation(trpc.workflows.update.mutationOptions({
        onSuccess: (data) => {
            toast.success(`Workflow ${data.name} saved`)
            // Steps added since the last save can follow their live status now (see useNodeStatus).
            window.dispatchEvent(new CustomEvent(WORKFLOW_SAVED_EVENT, { detail: { workflowId: data.id } }))
            queryClient.invalidateQueries(trpc.workflows.getMany.queryOptions({}))
            queryClient.invalidateQueries(trpc.workflows.getOne.queryOptions({
                id: data.id
            }))
        },
        onError: (error) => {
            toast.error(`Failed to save workflow ${error.message}`)
        }
    }))
}

export const useExecuteWorkflow = () => {
    const queryClient = useQueryClient()
    const trpc = useTRPC()
    const router = useRouter()

    return useMutation(trpc.workflows.execute.mutationOptions({
        onSuccess: (data) => {
            toast.success(`Workflow ${data.name} queued for execution`)
            // The sidebar's count of executions; the run is recorded a moment after it is queued.
            setTimeout(() => queryClient.invalidateQueries(trpc.executions.usage.pathFilter()), 3000)
        },
        onError: (error) => {
            // A used-up limit comes with its own explanation, so it isn't a failure of the workflow.
            if (error.data?.code === "TOO_MANY_REQUESTS") {
                // The sidebar's meter has already learned whether the Pro plan would give this account more runs a day.
                const upgrade = queryClient.getQueryData(trpc.executions.usage.queryKey())?.upgrade
                toast.error("Execution limit reached", {
                    description: error.message,
                    action: upgrade ? { label: "See Pro", onClick: () => router.push("/billing") } : undefined,
                })
                queryClient.invalidateQueries(trpc.executions.usage.pathFilter())
                return
            }
            toast.error(`Failed to execute workflow ${error.message}`)
        }
    }))
}

