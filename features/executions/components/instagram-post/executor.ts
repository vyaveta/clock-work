import { NonRetriableError } from "inngest";
import prisma from "@/lib/db";
import type { NodeExecutor, NodeExecutorParams } from "@/features/executions/types";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { getUploadedFiles } from "@/features/files/server/store";
import { createPublicFileUrl } from "@/features/files/server/public-link";
import { isLocalAddress } from "@/features/files/lib/app-url";
import { MetaApiError, getInstagramWithToken, graph } from "@/features/meta/server/graph";
import { errorText, fill, isWebUrl } from "@/features/meta/server/template";
import { INSTAGRAM_LIMITS, countHashtags, countMentions, type InstagramPostData } from "./types";

type Params = NodeExecutorParams<Partial<InstagramPostData>>;

/** About six minutes of waiting in total; images are usually ready on the first check. */
const MAX_STATUS_CHECKS = 40;

/** Meta errors become NonRetriableError: retrying a publish that went through would post twice. */
const meta = async <T>(fallback: string, call: () => Promise<T>) => {
    try {
        return await call();
    } catch (error) {
        throw new NonRetriableError(errorText(error, fallback), { cause: error });
    }
};

export const instagramPostExecutor: NodeExecutor<Partial<InstagramPostData>> = (params) =>
    withNodeStatus(params.step, params.nodeId, "Could not post to Instagram", () => publish(params));

async function publish({ data, nodeId, workflowId, context, step, report }: Params) {
    const variableName = data.variableName?.trim();
    const accountId = data.accountId;
    const credentialId = data.credentialId || undefined;
    if (!variableName) throw new NonRetriableError("Set a result variable name in the Instagram node.");
    if (!accountId) throw new NonRetriableError("Choose the Instagram account to post to.");

    const reel = data.mediaType === "reel";
    const upload = !reel && data.mediaSource === "upload" ? data.image ?? null : null;
    const mediaUrl = upload ? "" : fill(data.mediaUrl, context);
    if (!reel && data.mediaSource === "upload" && !upload) throw new NonRetriableError("Upload a JPEG image, or switch to an image link.");
    if (!upload && !isWebUrl(mediaUrl)) {
        throw new NonRetriableError(mediaUrl ? `"${mediaUrl}" is not a web address.` : `Instagram needs ${reel ? "a video" : "an image"} link to post.`);
    }
    // Instagram downloads the media itself, so a link to this computer or its network can never work. Said here, in plain words, not as Meta's error.
    if (!upload && isLocalAddress(mediaUrl)) {
        throw new NonRetriableError(`Instagram downloads the ${reel ? "video" : "image"} from its link, so the link must work from the internet. "${new URL(mediaUrl).host}" is only reachable from this computer. Run Clock Work at a public https address (the deployed app) and try again.`);
    }

    const caption = fill(data.caption, context);
    if (caption.length > INSTAGRAM_LIMITS.chars) throw new NonRetriableError(`The caption is ${caption.length.toLocaleString()} characters; Instagram allows ${INSTAGRAM_LIMITS.chars.toLocaleString()}.`);
    if (countHashtags(caption) > INSTAGRAM_LIMITS.hashtags) throw new NonRetriableError(`The caption has ${countHashtags(caption)} hashtags; Instagram allows ${INSTAGRAM_LIMITS.hashtags}.`);
    if (countMentions(caption) > INSTAGRAM_LIMITS.mentions) throw new NonRetriableError(`The caption mentions ${countMentions(caption)} accounts; Instagram allows ${INSTAGRAM_LIMITS.mentions}.`);

    const owner = await step.run(`instagram-owner-${nodeId}`, () =>
        prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true } }),
    );
    if (!owner) throw new NonRetriableError("Workflow was not found.");

    const kind = reel ? "reel" : "photo";
    // Recorded before posting, so a failed post still shows what was attempted.
    const planned = { platform: "instagram", account: data.accountName || accountId, accountId, kind, text: caption, media: mediaUrl || upload?.name };
    report?.({ input: planned });

    // 1. Meta downloads the media into an upload "container".
    const container = await step.run(`instagram-container-${nodeId}`, () => meta("Instagram did not accept the media.", async () => {
        const account = await getInstagramWithToken(owner.userId, accountId, credentialId);
        let imageUrl = mediaUrl;
        if (upload) {
            const [file] = await getUploadedFiles(owner.userId, [upload.id]);
            if (file.mimeType !== "image/jpeg") throw new MetaApiError("Instagram only accepts JPEG images. Upload a .jpg file.");
            imageUrl = createPublicFileUrl(upload.id, file.fileName);
        }
        const result = await graph<{ id: string }>(`${account.instagramId}/media`, {
            method: "POST",
            token: account.accessToken,
            appSecret: account.appSecret,
            params: reel
                ? { media_type: "REELS", video_url: mediaUrl, share_to_feed: data.shareToFeed ?? true, caption: caption || undefined }
                : { image_url: imageUrl, caption: caption || undefined },
            timeoutMs: 90_000,
        });
        return { id: result.id, username: account.instagramUsername ?? data.accountName ?? accountId };
    }));

    // 2. Wait until Meta has processed it: seconds for an image, up to minutes for a reel.
    for (let check = 0; ; check++) {
        const status = await step.run(`instagram-status-${nodeId}-${check}`, () => meta("Could not check the upload on Instagram.", async () => {
            const account = await getInstagramWithToken(owner.userId, accountId, credentialId);
            return graph<{ status_code?: string; status?: string }>(container.id, { token: account.accessToken, appSecret: account.appSecret, params: { fields: "status_code,status" } });
        }));
        if (status.status_code === "FINISHED" || status.status_code === "PUBLISHED") break;
        if (status.status_code === "ERROR" || status.status_code === "EXPIRED") {
            throw new NonRetriableError(`Instagram could not process the ${reel ? "video" : "image"}${status.status ? `: ${status.status}` : "."}`);
        }
        if (check >= MAX_STATUS_CHECKS) throw new NonRetriableError(`Instagram took more than six minutes to process the ${reel ? "video" : "image"}.`);
        await step.sleep(`instagram-wait-${nodeId}-${check}`, check < 5 ? "3s" : "10s");
    }

    // 3. Publish it to the profile.
    const published = await step.run(`instagram-publish-${nodeId}`, () => meta("Instagram did not publish the post.", async () => {
        const account = await getInstagramWithToken(owner.userId, accountId, credentialId);
        const result = await graph<{ id: string }>(`${account.instagramId}/media_publish`, {
            method: "POST",
            token: account.accessToken,
            appSecret: account.appSecret,
            params: { creation_id: container.id },
            timeoutMs: 90_000,
        });
        const details = await graph<{ permalink?: string }>(result.id, { token: account.accessToken, appSecret: account.appSecret, params: { fields: "permalink" } })
            .catch(() => ({ permalink: undefined }));
        return { posted: true, mediaId: result.id, url: details.permalink ?? null, username: container.username, kind };
    }));

    report?.({ input: { ...planned, account: `@${published.username}`, url: published.url ?? undefined, postId: published.mediaId, posted: true } });
    return { ...context, [variableName]: published };
}
