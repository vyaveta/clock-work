import { NonRetriableError } from "inngest";
import prisma from "@/lib/db";
import type { NodeExecutor, NodeExecutorParams } from "@/features/executions/types";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { getUploadedFiles } from "@/features/files/server/store";
import { LinkedInError, createShare, getAccountWithToken, uploadImage, type Share } from "@/features/linkedin/server/api";
import { errorText, fill, isWebUrl } from "@/features/meta/server/template";
import { LINKEDIN_MAX_CHARS, LINKEDIN_MAX_IMAGE_BYTES, type LinkedInPostData } from "./types";

type Params = NodeExecutorParams<Partial<LinkedInPostData>>;

/** Errors become NonRetriableError: retrying a post that did go through would publish it twice. */
const once = async <T>(fallback: string, call: () => Promise<T>) => {
    try {
        return await call();
    } catch (error) {
        throw new NonRetriableError(errorText(error, fallback), { cause: error });
    }
};

/** The kind of image, judged by its first bytes, not by its name or what a server calls it. */
const imageType = (bytes: Uint8Array) => {
    const starts = (...signature: number[]) => signature.every((value, index) => bytes[index] === value);
    return starts(0xff, 0xd8, 0xff) ? "image/jpeg" : starts(0x89, 0x50, 0x4e, 0x47) ? "image/png" : starts(0x47, 0x49, 0x46, 0x38) ? "image/gif" : null;
};

/** Reads an image link, refusing more than the limit without reading the rest. */
async function download(url: string) {
    const tooBig = () => new LinkedInError(`The image is larger than ${LINKEDIN_MAX_IMAGE_BYTES / 1024 / 1024} MB. Use a smaller one.`);
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000), cache: "no-store" }).catch(() => null);
    if (!response?.ok || !response.body) {
        throw new LinkedInError(`The image link could not be read${response ? ` (HTTP ${response.status})` : ""}. It must be public and point straight to the file.`);
    }
    if (Number(response.headers.get("content-length")) > LINKEDIN_MAX_IMAGE_BYTES) throw tooBig();
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > LINKEDIN_MAX_IMAGE_BYTES) {
            await reader.cancel();
            throw tooBig();
        }
        chunks.push(value);
    }
    return new Uint8Array(Buffer.concat(chunks));
}

async function loadImage(userId: string, upload: { id: string } | null, url: string) {
    const bytes = upload ? (await getUploadedFiles(userId, [upload.id]))[0].content : await download(url);
    const mimeType = imageType(bytes);
    if (!mimeType) throw new LinkedInError(`LinkedIn takes JPEG, PNG or GIF images. ${upload ? "Upload one of those." : "The image link must point straight to one."}`);
    return { bytes, mimeType };
}

export const linkedInPostExecutor: NodeExecutor<Partial<LinkedInPostData>> = (params) =>
    withNodeStatus(params.step, params.nodeId, "Could not post to LinkedIn", () => publish(params));

async function publish({ data, nodeId, workflowId, context, step, report }: Params) {
    const variableName = data.variableName?.trim();
    const accountId = data.accountId;
    const credentialId = data.credentialId || undefined;
    if (!variableName) throw new NonRetriableError("Set a result variable name in the LinkedIn node.");
    if (!accountId) throw new NonRetriableError("Choose the LinkedIn profile to post to.");

    const postType = data.postType ?? "text";
    const uploaded = data.imageSource === "upload";
    const text = fill(data.text, context);
    const link = postType === "link" ? fill(data.link, context) : "";
    const upload = postType === "image" && uploaded ? data.image ?? null : null;
    const imageUrl = postType === "image" && !uploaded ? fill(data.imageUrl, context) : "";

    if (postType === "text" && !text) throw new NonRetriableError("The post is empty. Write the text, or insert a variable that holds it.");
    if (postType === "link" && !isWebUrl(link)) throw new NonRetriableError(link ? `The link "${link}" is not a web address.` : "The link is empty.");
    if (postType === "image" && uploaded && !upload) throw new NonRetriableError("Upload an image, or switch to an image link.");
    if (postType === "image" && !uploaded && !isWebUrl(imageUrl)) {
        throw new NonRetriableError(imageUrl ? `The image link "${imageUrl}" is not a web address.` : "The image link is empty.");
    }
    if (text.length > LINKEDIN_MAX_CHARS) throw new NonRetriableError(`The post is ${text.length.toLocaleString()} characters; LinkedIn allows ${LINKEDIN_MAX_CHARS.toLocaleString()}.`);

    const visibility = data.visibility === "CONNECTIONS" ? "CONNECTIONS" : "PUBLIC";
    const owner = await step.run(`linkedin-owner-${nodeId}`, () =>
        prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true } }),
    );
    if (!owner) throw new NonRetriableError("Workflow was not found.");

    const kind = postType === "image" ? "photo" as const : postType;
    // Recorded before posting, so a failed post still shows what was attempted.
    const planned = { platform: "linkedin", account: data.accountName || accountId, accountId, kind, text, link: link || undefined, media: imageUrl || upload?.name, visibility };
    report?.({ input: planned });

    // 1. An image goes to LinkedIn first; the post then refers to it.
    const asset = kind === "photo"
        ? await step.run(`linkedin-image-${nodeId}`, () => once("LinkedIn did not accept the image.", async () => {
            const account = await getAccountWithToken(owner.userId, accountId, credentialId);
            return uploadImage(account.accessToken, account.memberId, await loadImage(owner.userId, upload, imageUrl));
        }))
        : "";

    // 2. Publish it to the profile.
    const posted = await step.run(`linkedin-post-${nodeId}`, () => once("LinkedIn did not publish the post.", async () => {
        const account = await getAccountWithToken(owner.userId, accountId, credentialId);
        const share: Share = kind === "photo" ? { kind, text, visibility, asset }
            : kind === "link" ? { kind, text, visibility, link }
                : { kind, text, visibility };
        const postId = await createShare(account.accessToken, account.memberId, share).catch((error: unknown) => {
            // No answer, or LinkedIn's own failure: the post may exist even so.
            if (error instanceof LinkedInError && (error.status === undefined || error.status >= 500)) {
                throw new LinkedInError(`${error.message} The post may still have gone out: check your profile before running this again.`, error.status);
            }
            throw error;
        });
        return { posted: true, postId, url: postId ? `https://www.linkedin.com/feed/update/${postId}/` : null, name: account.name, kind };
    }));

    report?.({ input: { ...planned, account: posted.name, url: posted.url ?? undefined, postId: posted.postId, posted: true } });
    return { ...context, [variableName]: posted };
}
