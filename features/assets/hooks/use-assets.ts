import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTRPC } from "@/trpc/client";
import { kindOfFile } from "../lib/kinds";
import { MAX_DOCUMENT_BYTES, megabytes } from "../lib/limits";
import { prepareImage } from "../lib/prepare-image";
import { prepareVideo } from "../lib/prepare-video";
import { uploadVideo } from "../lib/upload";

/** The signed-in person's assets and folders. Fetched again on open: another tab may have changed them. */
export const useAssets = (enabled = true) => {
    const trpc = useTRPC();
    return useQuery(trpc.assets.list.queryOptions(undefined, { enabled, staleTime: 0, refetchOnWindowFocus: true }));
};

export const useUpdateAsset = () => {
    const queryClient = useQueryClient();
    const trpc = useTRPC();
    return useMutation(trpc.assets.update.mutationOptions({
        onSuccess: () => {
            toast.success("Saved");
            return queryClient.invalidateQueries(trpc.assets.pathFilter());
        },
        onError: (error) => toast.error("Could not save", { description: error.message }),
    }));
};

export const useMoveAssets = () => {
    const queryClient = useQueryClient();
    const trpc = useTRPC();
    return useMutation(trpc.assets.move.mutationOptions({
        onSuccess: () => queryClient.invalidateQueries(trpc.assets.pathFilter()),
        onError: (error) => toast.error("Could not move it", { description: error.message }),
    }));
};

export const useSetAssetUsed = () => {
    const queryClient = useQueryClient();
    const trpc = useTRPC();
    return useMutation(trpc.assets.setUsed.mutationOptions({
        onSuccess: () => queryClient.invalidateQueries(trpc.assets.pathFilter()),
        onError: (error) => toast.error("Could not change it", { description: error.message }),
    }));
};

export const useResetAssetUsage = () => {
    const queryClient = useQueryClient();
    const trpc = useTRPC();
    return useMutation(trpc.assets.resetUsage.mutationOptions({
        onSuccess: (data) => {
            toast.success(data.reset ? `${data.reset} ${data.reset === 1 ? "asset" : "assets"} marked as not used` : "Everything was already not used");
            return queryClient.invalidateQueries(trpc.assets.pathFilter());
        },
        onError: (error) => toast.error("Could not change them", { description: error.message }),
    }));
};

export const useRemoveAsset = () => {
    const queryClient = useQueryClient();
    const trpc = useTRPC();
    return useMutation(trpc.assets.remove.mutationOptions({
        // Awaited, so the mutation stays pending until the list no longer shows the asset.
        onSuccess: async () => {
            await queryClient.invalidateQueries(trpc.assets.pathFilter());
            toast.success("Deleted");
        },
        onError: (error) => toast.error("Could not delete it", { description: error.message }),
    }));
};

export const useCreateFolder = () => {
    const queryClient = useQueryClient();
    const trpc = useTRPC();
    return useMutation(trpc.assets.createFolder.mutationOptions({
        onSuccess: async () => { await queryClient.invalidateQueries(trpc.assets.pathFilter()); },
    }));
};

export const useRenameFolder = () => {
    const queryClient = useQueryClient();
    const trpc = useTRPC();
    return useMutation(trpc.assets.renameFolder.mutationOptions({
        onSuccess: async () => { await queryClient.invalidateQueries(trpc.assets.pathFilter()); },
    }));
};

export const useDeleteFolder = () => {
    const queryClient = useQueryClient();
    const trpc = useTRPC();
    return useMutation(trpc.assets.deleteFolder.mutationOptions({
        onSuccess: async () => { await queryClient.invalidateQueries(trpc.assets.pathFilter()); },
        onError: (error) => toast.error("Could not delete the folder", { description: error.message }),
    }));
};

type Added = { added: number; failed: { name: string; message: string }[] };

/** Where an add is up to: which file of how many, and how much of it is sent (a video is the only one that takes a while). */
export type AddProgress = { index: number; total: number; name: string; fraction: number };

async function failure(response: Response) {
    const answer = await response.json().catch(() => ({})) as { error?: string };
    return answer.error || "The file could not be added.";
}

/** Gets one file ready in the browser and adds it. A picture is shrunk first; a video is read and sent in parts. */
async function addOne(file: File, folderId: string | null, report: (fraction: number) => void) {
    const kind = kindOfFile(file);
    if (kind === "video") {
        const video = await prepareVideo(file);
        await uploadVideo(video, { folderId, onProgress: report });
        return;
    }
    const body = new FormData();
    if (folderId) body.set("folderId", folderId);
    if (kind === "image") {
        const { picture, thumb, name } = await prepareImage(file);
        body.set("kind", "image");
        body.set("file", picture);
        if (thumb) body.set("thumb", thumb);
        body.set("name", name);
    } else if (kind === "document") {
        if (file.size > MAX_DOCUMENT_BYTES) throw new Error(`${file.name} is ${megabytes(file.size)}. A document can be up to ${megabytes(MAX_DOCUMENT_BYTES)}.`);
        body.set("kind", "document");
        body.set("file", file);
        body.set("name", file.name.replace(/\.[^.]+$/, "").trim() || "Document");
    } else {
        throw new Error("This kind of file cannot be added. Use a picture, an MP4, MOV or WebM video, or a PDF, Word or text file.");
    }
    const response = await fetch("/api/assets", { method: "POST", body });
    if (!response.ok) throw new Error(await failure(response));
    report(1);
}

/** Adds files one after the other, into a folder or none. */
export function useAddAssets() {
    const queryClient = useQueryClient();
    const trpc = useTRPC();
    const [progress, setProgress] = useState<AddProgress | null>(null);
    const mutation = useMutation<Added, Error, { files: File[]; folderId: string | null }>({
        mutationFn: async ({ files, folderId }) => {
            const result: Added = { added: 0, failed: [] };
            for (const [position, file] of files.entries()) {
                const report = (fraction: number) => setProgress({ index: position + 1, total: files.length, name: file.name, fraction });
                report(0);
                try {
                    await addOne(file, folderId, report);
                    result.added += 1;
                } catch (error) {
                    result.failed.push({ name: file.name || "A file", message: error instanceof Error ? error.message : "The file could not be added." });
                }
            }
            return result;
        },
        onSettled: () => setProgress(null),
        onSuccess: async ({ added, failed }) => {
            await queryClient.invalidateQueries(trpc.assets.pathFilter());
            if (added) toast.success(`${added} ${added === 1 ? "file" : "files"} added`);
            for (const { name, message } of failed.slice(0, 3)) toast.error(`${name} was not added`, { description: message });
            if (failed.length > 3) toast.error(`${failed.length - 3} more files were not added`);
        },
    });
    return { ...mutation, progress };
}
