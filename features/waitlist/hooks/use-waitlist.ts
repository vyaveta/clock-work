import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTRPC } from "@/trpc/client";

export const useSuspenseWaitlist = () => {
    const trpc = useTRPC();
    return useSuspenseQuery(trpc.waitlist.list.queryOptions());
};

/** For the admin tabs. Not suspended: the number may arrive after the page. */
export const useWaitingCount = () => {
    const trpc = useTRPC();
    return useQuery(trpc.waitlist.waitingCount.queryOptions());
};

/** Inviting changes the list and the accounts, so both are read again. */
function useRefreshWaitlist() {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    return () => Promise.all([
        queryClient.invalidateQueries(trpc.waitlist.pathFilter()),
        queryClient.invalidateQueries(trpc.admin.pathFilter()),
    ]);
}

export const useWaitlistInvite = () => {
    const trpc = useTRPC();
    const refresh = useRefreshWaitlist();
    return useMutation(trpc.waitlist.invite.mutationOptions({
        onSuccess: refresh,
        onError: (error) => toast.error("Could not invite them", { description: error.message }),
    }));
};

export const useRemoveFromWaitlist = () => {
    const trpc = useTRPC();
    const refresh = useRefreshWaitlist();
    return useMutation(trpc.waitlist.remove.mutationOptions({
        onSuccess: refresh,
        onError: (error) => toast.error("Could not remove them", { description: error.message }),
    }));
};

export const useEmailInvite = () => {
    const trpc = useTRPC();
    const refresh = useRefreshWaitlist();
    return useMutation(trpc.waitlist.sendInvite.mutationOptions({
        onSuccess: async ({ email }) => {
            await refresh();
            toast.success(`Invite emailed to ${email}`);
        },
        onError: (error) => toast.error("The email didn't go out", { description: error.message }),
    }));
};
