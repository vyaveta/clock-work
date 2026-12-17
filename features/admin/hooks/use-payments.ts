import { keepPreviousData, useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTRPC } from "@/trpc/client";
import type { PaymentQuery } from "../payments-query";

export const useSuspensePaymentSummary = () => {
    const trpc = useTRPC();
    return useSuspenseQuery(trpc.admin.paymentSummary.queryOptions());
};

/** One page of payments. The page on screen stays until the next one arrives, so typing in the search box doesn't flash. */
export const usePayments = (input: PaymentQuery) => {
    const trpc = useTRPC();
    return useQuery({ ...trpc.admin.payments.queryOptions(input), placeholderData: keepPreviousData });
};

/** Asks Polar for every order and every Pro subscription, then shows what it found. */
export const useRefreshPayments = () => {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    return useMutation(trpc.admin.refreshPayments.mutationOptions({
        onSuccess: async ({ orders, accounts }) => {
            await Promise.all([
                queryClient.invalidateQueries(trpc.admin.pathFilter()),
                queryClient.invalidateQueries(trpc.executions.usage.pathFilter()),
            ]);
            toast.success("Payments are up to date with Polar", {
                description: `${orders} ${orders === 1 ? "order" : "orders"} and ${accounts} ${accounts === 1 ? "account" : "accounts"} with Pro read.`,
            });
        },
        onError: (error) => toast.error("Could not refresh from Polar", { description: error.message }),
    }));
};
