import { useTRPC } from "@/trpc/client";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

export const useSuspenseProfile = () => {
    const trpc = useTRPC();
    return useSuspenseQuery(trpc.profile.get.queryOptions());
};

/**
 * Awaited in onSuccess, so a mutation stays pending until the page shows its result.
 * `everywhere` also re-renders the server parts of the page, like the sidebar's name and photo.
 */
export function useRefreshProfile() {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const router = useRouter();
    return async (everywhere = false) => {
        await queryClient.invalidateQueries(trpc.profile.get.queryFilter());
        if (everywhere) router.refresh();
    };
}

/** The form shows a problem with the name itself; anything else is a toast. */
export const useUpdateName = () => {
    const trpc = useTRPC();
    const refresh = useRefreshProfile();
    return useMutation(trpc.profile.updateName.mutationOptions({
        onSuccess: async () => {
            await refresh(true);
            toast.success("Name saved");
        },
        onError: (error) => {
            if (!error.data?.field) toast.error("Could not save your name", { description: error.message });
        },
    }));
};

export const useUpdateImage = () => {
    const trpc = useTRPC();
    const refresh = useRefreshProfile();
    return useMutation(trpc.profile.updateImage.mutationOptions({
        onSuccess: async ({ image }) => {
            await refresh(true);
            toast.success(image ? "Photo updated" : "Photo removed");
        },
        onError: (error) => toast.error("Could not change your photo", { description: error.message }),
    }));
};

/** The dialog shows a problem with the password itself; anything else is a toast. */
export const useSetPassword = () => {
    const trpc = useTRPC();
    const refresh = useRefreshProfile();
    return useMutation(trpc.profile.setPassword.mutationOptions({
        onSuccess: async () => {
            await refresh();
            toast.success("Password set", { description: "You can now also sign in with your email and this password." });
        },
        onError: (error) => {
            if (!error.data?.field) toast.error("Could not set a password", { description: error.message });
        },
    }));
};

export const useRevokeSession = () => {
    const trpc = useTRPC();
    const refresh = useRefreshProfile();
    return useMutation(trpc.profile.revokeSession.mutationOptions({
        onSuccess: async () => {
            await refresh();
            toast.success("Signed out of that device");
        },
        onError: async (error) => {
            await refresh();
            toast.error("Could not sign that device out", { description: error.message });
        },
    }));
};

export const useRevokeOtherSessions = () => {
    const trpc = useTRPC();
    const refresh = useRefreshProfile();
    return useMutation(trpc.profile.revokeOtherSessions.mutationOptions({
        onSuccess: async ({ count }) => {
            await refresh();
            toast.success(count ? `Signed out of ${count} other device${count === 1 ? "" : "s"}` : "No other device was signed in");
        },
        onError: (error) => toast.error("Could not sign the other devices out", { description: error.message }),
    }));
};

/**
 * Privacy, bio and links for other users. Explore and profile pages are read again too, since they
 * show the name as "Private user" or not. A problem with one field shows under it.
 */
export const useUpdatePublicProfile = () => {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const refresh = useRefreshProfile();
    return useMutation(trpc.profile.updatePublicProfile.mutationOptions({
        onSuccess: async () => {
            await Promise.all([
                refresh(),
                queryClient.invalidateQueries(trpc.people.pathFilter()),
                queryClient.invalidateQueries(trpc.explore.pathFilter()),
            ]);
        },
        onError: (error) => {
            if (!error.data?.field) toast.error("Could not save your public profile", { description: error.message });
        },
    }));
};
