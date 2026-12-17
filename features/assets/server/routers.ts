import { TRPCError } from "@trpc/server";
import z from "zod";
import { createTRPCRouter, protectedProcedure } from "@/trpc/init";
import { MAX_ASSETS, MAX_CAPTION, MAX_FOLDERS, MAX_FOLDER_NAME, MAX_NAME, MAX_STORAGE_BYTES } from "../lib/limits";
import { createFolder, deleteFolder, listFolders, renameFolder } from "./folders";
import { AssetError, listAssets, moveAssets, removeAsset, resetUsage, setAssetUsed, updateAsset } from "./store";

/** What the store says to the person goes through as it is; anything else is a real error. */
async function told<T>(work: Promise<T>) {
    try {
        return await work;
    } catch (error) {
        if (error instanceof AssetError) throw new TRPCError({ code: error.status === 404 ? "NOT_FOUND" : error.status === 409 ? "CONFLICT" : "BAD_REQUEST", message: error.message });
        throw error;
    }
}

export const assetsRouter = createTRPCRouter({
    /** The assets, newest first, the folders, and what an account may keep. */
    list: protectedProcedure.query(async ({ ctx }) => ({
        assets: await listAssets(ctx.auth.user.id),
        folders: await listFolders(ctx.auth.user.id),
        limits: { assets: MAX_ASSETS, bytes: MAX_STORAGE_BYTES, folders: MAX_FOLDERS },
    })),

    update: protectedProcedure
        .input(z.object({
            id: z.string(),
            name: z.string().max(MAX_NAME).optional(),
            caption: z.string().max(MAX_CAPTION).optional(),
            /** null takes it out of its folder. */
            folderId: z.string().nullable().optional(),
        }))
        .mutation(({ ctx, input }) => told(updateAsset(ctx.auth.user.id, input.id, { name: input.name, caption: input.caption, folderId: input.folderId }))),

    move: protectedProcedure
        .input(z.object({ ids: z.array(z.string()).min(1).max(MAX_ASSETS), folderId: z.string().nullable() }))
        .mutation(({ ctx, input }) => told(moveAssets(ctx.auth.user.id, input.ids, input.folderId))),

    setUsed: protectedProcedure
        .input(z.object({ id: z.string(), used: z.boolean() }))
        .mutation(({ ctx, input }) => told(setAssetUsed(ctx.auth.user.id, input.id, input.used))),

    resetUsage: protectedProcedure.mutation(async ({ ctx }) => ({ reset: await resetUsage(ctx.auth.user.id) })),

    remove: protectedProcedure
        .input(z.object({ id: z.string() }))
        .mutation(({ ctx, input }) => told(removeAsset(ctx.auth.user.id, input.id))),

    createFolder: protectedProcedure
        .input(z.object({ name: z.string().max(MAX_FOLDER_NAME * 2) }))
        .mutation(({ ctx, input }) => told(createFolder(ctx.auth.user.id, input.name))),

    renameFolder: protectedProcedure
        .input(z.object({ id: z.string(), name: z.string().max(MAX_FOLDER_NAME * 2) }))
        .mutation(({ ctx, input }) => told(renameFolder(ctx.auth.user.id, input.id, input.name))),

    /** The folder goes; what was in it stays, without a folder. */
    deleteFolder: protectedProcedure
        .input(z.object({ id: z.string() }))
        .mutation(({ ctx, input }) => told(deleteFolder(ctx.auth.user.id, input.id))),
});
