import { useTRPC } from "@/trpc/client";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import type { CredentialType } from "@/lib/generated/prisma/enums";
import { useShownCredentialsParams } from "./use-credentials-params";

type MutationError = { message: string; data?: { code?: string; field?: string } | null };

/** Errors the form shows itself (a field's message, or the upgrade dialog) get no toast. */
const shownByForm = (error: MutationError) => Boolean(error.data?.field) || error.data?.code === "FORBIDDEN";

export const useSuspenseCredentials = () => {
    const trpc = useTRPC();
    const { shown } = useShownCredentialsParams();
    return useSuspenseQuery(trpc.credentials.getMany.queryOptions(shown));
};

export const useSuspenseCredential = (id: string) => {
    const trpc = useTRPC();
    return useSuspenseQuery(trpc.credentials.getOne.queryOptions({ id }));
};

export const useCredentialsByType = (type: CredentialType, enabled = true) => {
    const trpc = useTRPC();
    // Always refetch on open: a credential may have just been added in another tab.
    return useQuery(trpc.credentials.getByType.queryOptions({ type }, { enabled, staleTime: 0, refetchOnWindowFocus: true }));
};

/** How many credentials they have of each kind. Empty until it is known. */
export const useOwnedCredentials = () => {
    const trpc = useTRPC();
    return useQuery(trpc.credentials.owned.queryOptions()).data ?? {};
};

/** Asks a service whether a saved key still works. What it says is shown beside the key, so there is no toast. */
export const useCheckCredential = () => {
    const trpc = useTRPC();
    return useMutation(trpc.credentials.check.mutationOptions());
};

export const useCreateCredential = () => {
    const queryClient = useQueryClient();
    const trpc = useTRPC();

    return useMutation(trpc.credentials.create.mutationOptions({
        onSuccess: (data) => {
            toast.success(`${data.name} saved`);
            queryClient.invalidateQueries(trpc.credentials.pathFilter());
            // Pika may use it, and files, quests, payments or codebases may be kept in it.
            queryClient.invalidateQueries(trpc.pika.pathFilter());
            queryClient.invalidateQueries(trpc.files.pathFilter());
            queryClient.invalidateQueries(trpc.quests.pathFilter());
            queryClient.invalidateQueries(trpc.money.pathFilter());
            queryClient.invalidateQueries(trpc.codebases.pathFilter());
        },
        onError: (error) => {
            if (!shownByForm(error)) toast.error("Could not save the credential", { description: error.message });
        },
    }));
};

export const useUpdateCredential = () => {
    const queryClient = useQueryClient();
    const trpc = useTRPC();

    return useMutation(trpc.credentials.update.mutationOptions({
        onSuccess: (data) => {
            const pages = data.disconnectedPages;
            toast.success(`${data.name} saved`, {
                description: pages ? `${pages} Page${pages === 1 ? " was" : "s were"} connected through the old app, so ${pages === 1 ? "it was" : "they were"} disconnected. Connect again from a Facebook or Instagram step.`
                    : data.disconnectedProfiles ? "The profile connected through the old app was disconnected. Connect again from a LinkedIn step."
                        : undefined,
            });
            queryClient.invalidateQueries(trpc.credentials.pathFilter());
            queryClient.invalidateQueries(trpc.pika.pathFilter());
            queryClient.invalidateQueries(trpc.files.pathFilter());
            queryClient.invalidateQueries(trpc.quests.pathFilter());
            queryClient.invalidateQueries(trpc.money.pathFilter());
            queryClient.invalidateQueries(trpc.codebases.pathFilter());
        },
        onError: (error) => {
            if (!shownByForm(error)) toast.error("Could not save the credential", { description: error.message });
        },
    }));
};

export const useSendTestMessage = () => {
    const trpc = useTRPC();

    return useMutation(trpc.credentials.sendTest.mutationOptions({
        onSuccess: (data) => {
            toast.success(`Test message sent to ${data.service}`, { description: "Look in the channel: a short message from Clock Work should be there." });
        },
        onError: (error) => {
            toast.error("The test message was not sent", { description: error.message });
        },
    }));
};

/** The chats that wrote to a Telegram bot lately, to pick a chat number from. */
export const useFindTelegramChats = () => {
    const trpc = useTRPC();

    return useMutation(trpc.credentials.telegramChats.mutationOptions({
        onError: (error) => {
            toast.error("Could not look for chats", { description: error.message });
        },
    }));
};

export const useRemoveCredential = () => {
    const queryClient = useQueryClient();
    const trpc = useTRPC();

    return useMutation(trpc.credentials.remove.mutationOptions({
        // Awaited, so the mutation stays pending until the lists no longer show the credential.
        onSuccess: async (data) => {
            await Promise.all([
                queryClient.invalidateQueries(trpc.credentials.getMany.queryFilter()),
                queryClient.invalidateQueries(trpc.credentials.getByType.queryFilter()),
                queryClient.invalidateQueries(trpc.credentials.owned.queryFilter()),
                queryClient.invalidateQueries(trpc.pika.pathFilter()),
                queryClient.invalidateQueries(trpc.quests.pathFilter()),
                queryClient.invalidateQueries(trpc.money.pathFilter()),
                queryClient.invalidateQueries(trpc.codebases.pathFilter()),
            ]);
            queryClient.removeQueries(trpc.credentials.getOne.queryFilter({ id: data.id }));
            toast.success(`${data.name} deleted`);
        },
        onError: (error) => {
            toast.error("Could not delete the credential", { description: error.message });
        },
    }));
};
