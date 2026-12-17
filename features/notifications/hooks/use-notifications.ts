import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTRPC } from "@/trpc/client";
import type { NotificationType } from "@/lib/generated/prisma/enums";
import { UNREAD_POLL_MS } from "../lib/constants";
import { normalizeChannels, type NotificationSettings } from "../lib/types";

/**
 * How many notifications are unread, for the bell and the sidebar. Both ask the same question, so it is
 * looked up once; it is checked again every minute and whenever the tab is looked at again.
 */
export const useUnreadCount = (signedIn = true) => {
    const trpc = useTRPC();
    return useQuery(trpc.notifications.unreadCount.queryOptions(undefined, {
        enabled: signedIn,
        refetchInterval: UNREAD_POLL_MS,
        refetchOnWindowFocus: true,
    }));
};

export const useNotifications = (input: { filter: "all" | "unread"; limit: number }) => {
    const trpc = useTRPC();
    return useQuery({
        ...trpc.notifications.list.queryOptions(input),
        // Showing more, or switching the filter, keeps the list on screen until the new one arrives.
        placeholderData: keepPreviousData,
        refetchInterval: UNREAD_POLL_MS,
    });
};

/** The list and the number on the bell both change when something is read or deleted. */
function useRefreshNotifications() {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    return () => Promise.all([
        queryClient.invalidateQueries(trpc.notifications.list.pathFilter()),
        queryClient.invalidateQueries(trpc.notifications.unreadCount.pathFilter()),
    ]);
}

export const useMarkRead = () => {
    const trpc = useTRPC();
    const refresh = useRefreshNotifications();
    return useMutation(trpc.notifications.markRead.mutationOptions({
        onSettled: () => refresh(),
    }));
};

export const useMarkAllRead = () => {
    const trpc = useTRPC();
    const refresh = useRefreshNotifications();
    return useMutation(trpc.notifications.markAllRead.mutationOptions({
        onSuccess: () => refresh(),
        onError: (error) => toast.error("Could not mark them as read", { description: error.message }),
    }));
};

export const useDismissNotification = () => {
    const trpc = useTRPC();
    const refresh = useRefreshNotifications();
    return useMutation(trpc.notifications.dismiss.mutationOptions({
        onSuccess: () => refresh(),
        onError: (error) => toast.error("Could not remove it", { description: error.message }),
    }));
};

export const useNotificationSettings = () => {
    const trpc = useTRPC();
    return useQuery(trpc.notifications.settings.queryOptions());
};

/**
 * Changes where one type of notification reaches the person. The switch moves at once and goes back,
 * with a message, if the server says no.
 */
export const useSetNotificationSetting = () => {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const key = trpc.notifications.settings.queryKey();
    return useMutation(trpc.notifications.setSetting.mutationOptions({
        onMutate: async (change: { type: NotificationType; inApp: boolean; push: boolean }) => {
            await queryClient.cancelQueries({ queryKey: key });
            const before = queryClient.getQueryData<NotificationSettings>(key);
            if (before) queryClient.setQueryData<NotificationSettings>(key, { ...before, [change.type]: normalizeChannels(change) });
            return { before };
        },
        onError: (error, _change, context) => {
            if (context?.before) queryClient.setQueryData(key, context.before);
            toast.error("Could not save that setting", { description: error.message });
        },
        onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
    }));
};
