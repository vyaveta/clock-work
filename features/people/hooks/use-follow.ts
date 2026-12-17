import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTRPC } from "@/trpc/client";

/**
 * Follows or unfollows someone. Stays pending until the profile shows the new counts, so the button can
 * show the state it is heading for from `variables` meanwhile.
 */
export const useSetFollow = () => {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const refresh = () => queryClient.invalidateQueries(trpc.people.pathFilter());
    return useMutation(trpc.people.setFollow.mutationOptions({
        onSuccess: refresh,
        onError: async (error) => {
            await refresh();
            toast.error("Could not change that", { description: error.message });
        },
    }));
};

/** Who follows a person, or who they follow. The list on screen stays while more are loaded. */
export const useFollows = (input: { userId: string; direction: "followers" | "following"; limit: number }, enabled: boolean) => {
    const trpc = useTRPC();
    return useQuery({ ...trpc.people.follows.queryOptions(input, { enabled }), placeholderData: keepPreviousData });
};
