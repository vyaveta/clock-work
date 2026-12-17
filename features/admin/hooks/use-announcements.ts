import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTRPC } from "@/trpc/client";

/** What was sent so far, newest first. */
export const useSuspenseAnnouncements = () => {
    const trpc = useTRPC();
    return useSuspenseQuery(trpc.announcements.list.queryOptions());
};

/** How many people and devices a new announcement would reach, and whether push is set up. */
export const useSuspenseAudience = () => {
    const trpc = useTRPC();
    return useSuspenseQuery(trpc.announcements.audience.queryOptions());
};

function useRefreshAnnouncements() {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    return () => queryClient.invalidateQueries(trpc.announcements.pathFilter());
}

/** The caller shows the message and clears the form; a mistake in one field is shown under that field. */
export const useSendAnnouncement = () => {
    const trpc = useTRPC();
    const refresh = useRefreshAnnouncements();
    return useMutation(trpc.announcements.send.mutationOptions({
        onSuccess: () => refresh(),
        onError: (error) => {
            if (!error.data?.field) toast.error("Could not send it", { description: error.message });
        },
    }));
};

export const useDeleteAnnouncement = () => {
    const trpc = useTRPC();
    const refresh = useRefreshAnnouncements();
    return useMutation(trpc.announcements.remove.mutationOptions({
        onSuccess: async () => {
            await refresh();
            toast.success("Deleted. It is gone from everyone's notifications.");
        },
        onError: async (error) => {
            await refresh();
            toast.error("Could not delete it", { description: error.message });
        },
    }));
};
