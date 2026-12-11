import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTRPC } from "@/trpc/client";

export const useSuspenseMyFeedback = () => {
    const trpc = useTRPC();
    return useSuspenseQuery(trpc.feedback.mine.queryOptions());
};

export const useSuspenseAllFeedback = () => {
    const trpc = useTRPC();
    return useSuspenseQuery(trpc.feedback.all.queryOptions());
};

/** For admins. Not suspended: the number may arrive after the page. */
export const useOpenFeedbackCount = () => {
    const trpc = useTRPC();
    return useQuery(trpc.feedback.openCount.queryOptions());
};

/** Awaited in onSuccess, so a mutation stays pending until the page shows its result. */
function useRefreshFeedback() {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    return () => queryClient.invalidateQueries(trpc.feedback.pathFilter());
}

/** A plain upload rather than tRPC, because it carries pictures. */
export const useSendFeedback = () => {
    const refresh = useRefreshFeedback();
    return useMutation({
        mutationFn: async (form: FormData) => {
            const response = await fetch("/api/feedback", { method: "POST", body: form });
            if (response.ok) return;
            const body: { error?: string } = await response.json().catch(() => ({}));
            throw new Error(body.error || "The report couldn't be sent. Try again.");
        },
        onSuccess: async () => {
            await refresh();
            toast.success("Thanks, it was sent");
        },
        onError: (error) => toast.error("Could not send it", { description: error.message }),
    });
};

export const useSetFeedbackStatus = () => {
    const trpc = useTRPC();
    const refresh = useRefreshFeedback();
    return useMutation(trpc.feedback.setStatus.mutationOptions({
        // Said here, not by the card: with a status filter on, the card leaves the list as it refreshes.
        onSuccess: async () => {
            await refresh();
            toast.success("Status changed");
        },
        onError: (error) => toast.error("Could not change the status", { description: error.message }),
    }));
};
