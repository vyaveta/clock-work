import { TRPCError } from "@trpc/server";
import z from "zod";
import prisma from "@/lib/db";
import { NodeType } from "@/lib/generated/prisma/enums";
import { createTRPCRouter, pageProcedure } from "@/trpc/init";
import { LINKS_PER_CHECK, MAX_LINK_CHARS, directLink, parseLinks } from "../lib/links";
import { MAX_ASSETS, MAX_CAPTION, MAX_FOLDERS, MAX_FOLDER_NAME, MAX_NAME, MAX_STORAGE_BYTES } from "../lib/limits";
import { createFolder, deleteFolder, listFolders, renameFolder } from "./folders";
import type { CheckedLink } from "../types";
import { LinkError, inspectLink, instagramReason } from "./link-check";
import { countLinkUses, linkUsesOf, resetLinkUses } from "./link-uses";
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

async function checkLink(link: string): Promise<CheckedLink> {
    try {
        const file = await inspectLink(directLink(link));
        return { link, ok: true, file, instagram: instagramReason(file) };
    } catch (error) {
        if (error instanceof LinkError) return { link, ok: false, message: error.message };
        throw error;
    }
}

export const assetsRouter = createTRPCRouter({
    /** The assets, newest first, the folders, and what an account may keep. */
    list: pageProcedure("/assets", "/workflows").query(async ({ ctx }) => ({
        assets: await listAssets(ctx.auth.user.id),
        folders: await listFolders(ctx.auth.user.id),
        limits: { assets: MAX_ASSETS, bytes: MAX_STORAGE_BYTES, folders: MAX_FOLDERS },
    })),

    update: pageProcedure("/assets")
        .input(z.object({
            id: z.string(),
            name: z.string().max(MAX_NAME).optional(),
            caption: z.string().max(MAX_CAPTION).optional(),
            /** null takes it out of its folder. */
            folderId: z.string().nullable().optional(),
        }))
        .mutation(({ ctx, input }) => told(updateAsset(ctx.auth.user.id, input.id, { name: input.name, caption: input.caption, folderId: input.folderId }))),

    move: pageProcedure("/assets")
        .input(z.object({ ids: z.array(z.string()).min(1).max(MAX_ASSETS), folderId: z.string().nullable() }))
        .mutation(({ ctx, input }) => told(moveAssets(ctx.auth.user.id, input.ids, input.folderId))),

    setUsed: pageProcedure("/assets")
        .input(z.object({ id: z.string(), used: z.boolean() }))
        .mutation(({ ctx, input }) => told(setAssetUsed(ctx.auth.user.id, input.id, input.used))),

    resetUsage: pageProcedure("/assets").mutation(async ({ ctx }) => ({ reset: await resetUsage(ctx.auth.user.id) })),

    remove: pageProcedure("/assets")
        .input(z.object({ id: z.string() }))
        .mutation(({ ctx, input }) => told(removeAsset(ctx.auth.user.id, input.id))),

    createFolder: pageProcedure("/assets")
        .input(z.object({ name: z.string().max(MAX_FOLDER_NAME * 2) }))
        .mutation(({ ctx, input }) => told(createFolder(ctx.auth.user.id, input.name))),

    renameFolder: pageProcedure("/assets")
        .input(z.object({ id: z.string(), name: z.string().max(MAX_FOLDER_NAME * 2) }))
        .mutation(({ ctx, input }) => told(renameFolder(ctx.auth.user.id, input.id, input.name))),

    /** The folder goes; what was in it stays, without a folder. */
    deleteFolder: pageProcedure("/assets")
        .input(z.object({ id: z.string() }))
        .mutation(({ ctx, input }) => told(deleteFolder(ctx.auth.user.id, input.id))),

    /** Looks at files in the person's own storage, a few at a time, for the Assets step's "Check links" button. */
    checkLinks: pageProcedure("/assets")
        .input(z.object({ links: z.array(z.string().min(1).max(MAX_LINK_CHARS)).min(1).max(LINKS_PER_CHECK) }))
        .mutation(({ input }) => Promise.all(input.links.map(checkLink))),

    /**
     * Which of a step's links have been used. Only fingerprints of links are kept, so they are matched with the links
     * in the step as it was last saved. `total` also counts links a variable gave.
     */
    linkUses: pageProcedure("/assets")
        .input(z.object({ nodeId: z.string().max(100) }))
        .query(async ({ ctx, input }) => {
            const userId = ctx.auth.user.id;
            const node = await prisma.node.findFirst({ where: { id: input.nodeId, type: NodeType.ASSETS, workflow: { userId } }, select: { data: true } });
            const saved = node?.data && typeof node.data === "object" && "ownLinks" in node.data && typeof node.data.ownLinks === "string" ? node.data.ownLinks : "";
            const links = parseLinks(saved).filter((line) => !line.hasVariables).map((line) => line.link);
            const seen = await linkUsesOf(userId, input.nodeId).read(links.map(directLink));
            return {
                used: links.flatMap((link) => {
                    const use = seen.get(directLink(link));
                    return use ? [{ link, count: use.count, lastUsedAt: use.lastUsedAt }] : [];
                }),
                total: await countLinkUses(userId, input.nodeId),
            };
        }),

    resetLinkUses: pageProcedure("/assets")
        .input(z.object({ nodeId: z.string().max(100) }))
        .mutation(async ({ ctx, input }) => ({ reset: await resetLinkUses(ctx.auth.user.id, input.nodeId) })),
});
