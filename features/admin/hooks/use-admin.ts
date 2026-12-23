import { useTRPC } from "@/trpc/client";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";

export const useSuspenseAdminOverview = () => {
    const trpc = useTRPC();
    return useSuspenseQuery(trpc.admin.overview.queryOptions());
};

/** Awaited in onSuccess, so a mutation stays pending until the page shows its result. */
function useRefreshAdmin() {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    return () => queryClient.invalidateQueries(trpc.admin.pathFilter());
}

export const useSetAccountLimit = () => {
    const trpc = useTRPC();
    const refresh = useRefreshAdmin();
    return useMutation(trpc.admin.setAccountLimit.mutationOptions({
        onSuccess: async ({ accountLimit }) => {
            await refresh();
            toast.success(`Account limit set to ${accountLimit}`);
        },
        onError: (error) => toast.error("Could not change the limit", { description: error.message }),
    }));
};

export const useSetExecutionDefaults = () => {
    const trpc = useTRPC();
    const refresh = useRefreshAdmin();
    return useMutation(trpc.admin.setExecutionDefaults.mutationOptions({
        onSuccess: async ({ cleared }) => {
            await refresh();
            toast.success("Execution limits saved", {
                description: cleared
                    ? `${cleared} ${cleared === 1 ? "account" : "accounts"} with their own limits now follow these numbers too.`
                    : "Accounts with limits of their own keep them.",
            });
        },
        onError: (error) => toast.error("Could not save the limits", { description: error.message }),
    }));
};

export const useSetUserExecutionLimits = () => {
    const trpc = useTRPC();
    const refresh = useRefreshAdmin();
    return useMutation(trpc.admin.setUserExecutionLimits.mutationOptions({
        onSuccess: async ({ name }) => {
            await refresh();
            toast.success(`Limits saved for ${name}`);
        },
        onError: (error) => toast.error("Could not save the limits", { description: error.message }),
    }));
};

export const useSetFileLimits = () => {
    const trpc = useTRPC();
    const refresh = useRefreshAdmin();
    return useMutation(trpc.admin.setFileLimits.mutationOptions({
        onSuccess: async ({ cleared }) => {
            await refresh();
            toast.success("File limits saved", {
                description: cleared
                    ? `${cleared === 1 ? "1 account with its own limits now follows" : `${cleared} accounts with their own limits now follow`} these numbers too.`
                    : "Accounts with limits of their own keep them.",
            });
        },
        onError: (error) => toast.error("Could not save the limits", { description: error.message }),
    }));
};

export const useSetUserFileLimits = () => {
    const trpc = useTRPC();
    const refresh = useRefreshAdmin();
    return useMutation(trpc.admin.setUserFileLimits.mutationOptions({
        onSuccess: async ({ name }) => {
            await refresh();
            toast.success(`File limits saved for ${name}`);
        },
        onError: (error) => toast.error("Could not save the limits", { description: error.message }),
    }));
};

/** The form shows a problem with one of its fields itself; anything else is a toast. */
export const useCreateAccount = () => {
    const trpc = useTRPC();
    const refresh = useRefreshAdmin();
    return useMutation(trpc.admin.createAccount.mutationOptions({
        onSuccess: refresh,
        onError: (error) => {
            if (!error.data?.field) toast.error("Could not create the account", { description: error.message });
        },
    }));
};

export const useNewInvite = () => {
    const trpc = useTRPC();
    return useMutation(trpc.admin.newInvite.mutationOptions({
        onError: (error) => toast.error("Could not make a new link", { description: error.message }),
    }));
};

export const useBanUser = () => {
    const trpc = useTRPC();
    const refresh = useRefreshAdmin();
    return useMutation(trpc.admin.ban.mutationOptions({
        onSuccess: async ({ name }) => {
            await refresh();
            toast.success(`${name} is banned`, { description: "They were signed out and can't sign in until you unban them." });
        },
        onError: (error) => toast.error("Could not ban this account", { description: error.message }),
    }));
};

export const useUnbanUser = () => {
    const trpc = useTRPC();
    const refresh = useRefreshAdmin();
    return useMutation(trpc.admin.unban.mutationOptions({
        onSuccess: async ({ name, invitePending }) => {
            await refresh();
            if (invitePending) {
                toast.success(`${name} is unbanned`, { description: "Make them a new invite link from their account's menu, so they can set a password." });
            } else {
                toast.success(`${name} can sign in again`, { description: "Their workflows run again from now on." });
            }
        },
        onError: (error) => toast.error("Could not unban this account", { description: error.message }),
    }));
};
