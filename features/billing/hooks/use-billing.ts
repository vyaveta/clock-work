"use client";

import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

/** The billing page: the plan, the price, what each plan allows and the payments so far. */
export const useSuspenseBilling = () => {
    const trpc = useTRPC();
    return useSuspenseQuery(trpc.billing.status.queryOptions());
};

/** For small things that show the price or the plan (the upgrade dialog): not suspended, and only read when asked for. */
export const useBilling = (enabled = true) => {
    const trpc = useTRPC();
    return useQuery(trpc.billing.status.queryOptions(undefined, { enabled, staleTime: 60_000 }));
};

/** Asks Polar about this account now. The plan on screen and the run meter are then read again. */
export const useSyncBilling = () => {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    return useMutation(trpc.billing.sync.mutationOptions({
        onSuccess: (status) => {
            queryClient.setQueryData(trpc.billing.status.queryKey(), status);
            return queryClient.invalidateQueries(trpc.executions.usage.pathFilter());
        },
    }));
};
