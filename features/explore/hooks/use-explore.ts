import { useDeferredValue } from "react";
import { useQueryStates } from "nuqs";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTRPC } from "@/trpc/client";
import { exploreParams } from "../params";

export const useExploreParams = () => useQueryStates(exploreParams);

/**
 * The search, filters and page the list on screen was loaded for. While newer ones load, this lags
 * behind the URL, so the current cards stay up instead of a loading skeleton.
 */
export const useShownExploreParams = () => {
    const [params] = useExploreParams();
    const shown = useDeferredValue(params);
    return { shown, updating: JSON.stringify(shown) !== JSON.stringify(params) };
};

export const useSuspenseExplore = () => {
    const trpc = useTRPC();
    const { shown } = useShownExploreParams();
    return useSuspenseQuery(trpc.explore.list.queryOptions(shown));
};

export const useExploreTags = () => {
    const trpc = useTRPC();
    return useQuery(trpc.explore.tags.queryOptions());
};

export const useSuspensePublicWorkflow = (publicId: string) => {
    const trpc = useTRPC();
    return useSuspenseQuery(trpc.explore.get.queryOptions({ publicId }));
};

/** Everything that shows stars, forks or sharing: Explore, profiles and the user's own workflows. */
function useRefreshShared() {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    return () => Promise.all([
        queryClient.invalidateQueries(trpc.explore.pathFilter()),
        queryClient.invalidateQueries(trpc.people.pathFilter()),
        queryClient.invalidateQueries(trpc.workflows.getMany.pathFilter()),
    ]);
}

/**
 * Stars or unstars a public workflow. Stays pending until the lists show the new count, so a
 * button can show the expected state from `variables` meanwhile.
 */
export const useSetStar = () => {
    const trpc = useTRPC();
    const refresh = useRefreshShared();
    return useMutation(trpc.explore.setStar.mutationOptions({
        onSuccess: async () => {
            await refresh();
        },
        onError: async (error) => {
            await refresh();
            toast.error("Could not change your star", { description: error.message });
        },
    }));
};

/**
 * Copies a public workflow into the user's own workflows. The lists refresh in the background:
 * the person goes on to the copy without waiting for them.
 */
export const useForkWorkflow = () => {
    const trpc = useTRPC();
    const refresh = useRefreshShared();
    return useMutation(trpc.explore.fork.mutationOptions({
        onSuccess: () => {
            void refresh();
        },
        onError: (error) => toast.error("Could not fork this workflow", { description: error.message }),
    }));
};

/**
 * Who can see a workflow, and its description and tags. A problem with one field shows under it.
 * The dialog closes once the server has saved; pages showing the workflow catch up in the background.
 */
export const useUpdateSharing = () => {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const refresh = useRefreshShared();
    return useMutation(trpc.workflows.updateSharing.mutationOptions({
        onSuccess: (workflow) => {
            void refresh();
            void queryClient.invalidateQueries(trpc.workflows.getOne.queryFilter({ id: workflow.id }));
        },
        onError: (error) => {
            if (!error.data?.field) toast.error("Could not save sharing settings", { description: error.message });
        },
    }));
};
