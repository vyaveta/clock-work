import { NonRetriableError } from "inngest";
import prisma from "@/lib/db";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import type { NodeExecutor, NodeExecutorParams } from "@/features/executions/types";
import { render } from "@/features/executions/components/modify/apply";
import { isPublicUrl } from "@/features/files/lib/app-url";
import { canMakeLinks, signedAssetLink } from "@/features/assets/server/public-link";
import { AssetError, deleteAsset, pickAsset } from "@/features/assets/server/store";
import { ASSET_ID, assetsProblem, modeLabel, toAssetsData, type AssetsData } from "./config";

type Params = NodeExecutorParams<Partial<AssetsData>>;

/**
 * Assets: picks a picture, a video or a document from the person's assets and gives later steps its web address,
 * caption and size, or deletes an asset. The pick (and the "used" mark) or the deletion happens in one step of the
 * run, so a retry or a replay gets the same asset and never uses or deletes a second one. See
 * documentation/ASSETS_AND_APIFY_NODES.md.
 */
export const assetsExecutor: NodeExecutor<Partial<AssetsData>> = (params) => {
    const config = toAssetsData(params.data);
    return withNodeStatus(params.step, params.nodeId, config.action === "delete" ? "Could not delete the asset" : "Could not pick an asset", () => (config.action === "delete" ? remove(params, config) : pick(params, config)));
};

async function ownerOf(workflowId: string) {
    const owner = await prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true } });
    if (!owner) throw new NonRetriableError("Workflow was not found.");
    return owner.userId;
}

async function pick({ nodeId, workflowId, context, step, report }: Params, config: AssetsData) {
    // Bad settings won't get better on a retry.
    const problem = assetsProblem(config);
    if (problem) throw new NonRetriableError(`Assets: ${problem.message}`);

    const options = {
        pick: modeLabel(config.mode, config.kind),
        folder: config.mode === "specific" ? undefined : config.folderName || undefined,
        onlyInstagram: config.mode === "specific" || config.kind === "document" ? undefined : config.instagramOnly,
    };
    // Recorded first, so a failed pick still shows what was asked for.
    report?.({ input: { action: "pick", ...options } });

    const picked = await step.run(`assets-${nodeId}`, async () => {
        // Checked before anything is used up: without the app's address, no asset can have a link.
        if (!canMakeLinks()) {
            throw new NonRetriableError("Assets: NEXT_PUBLIC_APP_URL is not set on the server, so an asset cannot get a web address. Set it to the address Clock Work runs at.");
        }
        const userId = await ownerOf(workflowId);

        try {
            const result = await pickAsset(userId, {
                mode: config.mode,
                assetId: config.assetId,
                kind: config.kind,
                folderId: config.folderId || undefined,
                markUsed: config.markUsed,
                startOver: config.startOver,
                instagramOnly: config.instagramOnly && config.kind !== "document",
            });
            const { asset } = result;
            const link = signedAssetLink(asset.id, asset.name, asset.mimeType);
            // Only plain values leave the step: what it returns is kept by Inngest.
            return {
                id: asset.id,
                name: asset.name,
                caption: asset.caption,
                kind: asset.kind,
                mimeType: asset.mimeType,
                width: asset.width,
                height: asset.height,
                durationSeconds: asset.durationSeconds,
                sizeBytes: asset.sizeBytes,
                folder: result.folder,
                url: link.url,
                public: isPublicUrl(link.url),
                expiresAt: link.expiresAt.toISOString(),
                timesUsed: asset.usedCount,
                remaining: result.remaining,
                total: result.total,
                restarted: result.restarted,
            };
        } catch (error) {
            // What the store says is meant to be read: a missing asset, nothing to pick, everything used.
            if (error instanceof AssetError) throw new NonRetriableError(`Assets: ${error.message}`, { cause: error });
            throw error;
        }
    });

    report?.({
        input: {
            action: "pick",
            ...options,
            asset: picked.name,
            assetId: picked.id,
            kind: picked.kind,
            restarted: picked.restarted || undefined,
            remaining: picked.remaining,
        },
    });

    return { ...context, [config.variableName]: picked };
}

async function remove({ nodeId, workflowId, context, step, report }: Params, config: AssetsData) {
    const problem = assetsProblem(config);
    if (problem) throw new NonRetriableError(`Assets: ${problem.message}`);

    // Which asset: the one chosen in the settings, or whatever an earlier step named. Worked out before the step so a
    // template that does not give an ID is told at once and nothing is deleted.
    let id = config.assetId;
    if (config.deleteTarget === "earlier") {
        try {
            id = render(config.deleteTemplate, context).trim();
        } catch {
            throw new NonRetriableError(`Assets: "${config.deleteTemplate.slice(0, 60)}" can't be read. Use the ID from an earlier Assets step, such as {{image.id}}.`);
        }
        if (!ASSET_ID.test(id)) {
            throw new NonRetriableError(`Assets: "${id.slice(0, 60)}" is not the ID of an asset. Use the ID from an earlier Assets step, such as {{image.id}}.`);
        }
    }
    report?.({ input: { action: "delete", assetId: id, ...(config.assetName && config.deleteTarget === "chosen" ? { asset: config.assetName } : {}) } });

    const outcome = await step.run(`assets-${nodeId}`, async () => {
        const userId = await ownerOf(workflowId);
        const removed = await deleteAsset(userId, id);
        // Already gone (deleted by hand, or by an earlier run) is the state that was asked for: not an error.
        return removed ? { deleted: true, id: removed.id, name: removed.name, kind: removed.kind } : { deleted: false, id, name: config.assetName, kind: "" };
    });

    report?.({ input: { action: "delete", assetId: outcome.id, asset: outcome.name || undefined, kind: outcome.kind || undefined, deleted: outcome.deleted } });

    return { ...context, [config.variableName]: outcome };
}
