import { useTRPC } from "@/trpc/client";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import type { CredentialType } from "@/lib/generated/prisma/enums";
import { useCredentialsParams } from "./use-credentials-params";

export const useSuspenseCredentials = () => {
    const trpc = useTRPC();
    const [params] = useCredentialsParams();
    return useSuspenseQuery(trpc.credentials.getMany.queryOptions(params));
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

export const useCreateCredential = () => {
    const queryClient = useQueryClient();
    const trpc = useTRPC();

    return useMutation(trpc.credentials.create.mutationOptions({
        onSuccess: (data) => {
            toast.success(`Credential ${data.name} created`);
            queryClient.invalidateQueries(trpc.credentials.pathFilter());
        },
        onError: (error) => {
            toast.error(`Failed to create credential: ${error.message}`);
        },
    }));
};

export const useUpdateCredential = () => {
    const queryClient = useQueryClient();
    const trpc = useTRPC();

    return useMutation(trpc.credentials.update.mutationOptions({
        onSuccess: (data) => {
            toast.success(`Credential ${data.name} saved`);
            queryClient.invalidateQueries(trpc.credentials.pathFilter());
        },
        onError: (error) => {
            toast.error(`Failed to save credential: ${error.message}`);
        },
    }));
};

export const useRemoveCredential = () => {
    const queryClient = useQueryClient();
    const trpc = useTRPC();

    return useMutation(trpc.credentials.remove.mutationOptions({
        onSuccess: (data) => {
            toast.success(`Credential ${data.name} removed`);
            queryClient.invalidateQueries(trpc.credentials.getMany.queryFilter());
            queryClient.invalidateQueries(trpc.credentials.getByType.queryFilter());
            queryClient.removeQueries(trpc.credentials.getOne.queryFilter({ id: data.id }));
        },
        onError: (error) => {
            toast.error(`Failed to remove credential: ${error.message}`);
        },
    }));
};
