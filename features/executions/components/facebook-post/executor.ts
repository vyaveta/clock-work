import { NonRetriableError } from "inngest";
import prisma from "@/lib/db";
import type { NodeExecutor, NodeExecutorParams } from "@/features/executions/types";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { getUploadedFiles } from "@/features/files/server/store";
import { MetaApiError, getPageWithToken, graph } from "@/features/meta/server/graph";
import { errorText, fill, isWebUrl } from "@/features/meta/server/template";
import { FACEBOOK_MAX_CHARS, type FacebookPostData } from "./types";

type Params = NodeExecutorParams<Partial<FacebookPostData>>;

export const facebookPostExecutor: NodeExecutor<Partial<FacebookPostData>> = (params) =>
    withNodeStatus(params.step, params.nodeId, "Could not post to Facebook", () => postToPage(params));

async function postToPage({ data, nodeId, workflowId, context, step, report }: Params) {
    const variableName = data.variableName?.trim();
    const pageId = data.pageId;
    if (!variableName) throw new NonRetriableError("Set a result variable name in the Facebook node.");
    if (!pageId) throw new NonRetriableError("Choose the Facebook Page to post to.");

    const message = fill(data.message, context);
    const link = fill(data.link, context);
    const imageUrl = data.imageSource === "url" ? fill(data.imageUrl, context) : "";
    const upload = data.imageSource === "upload" ? data.image ?? null : null;
    if (link && !isWebUrl(link)) throw new NonRetriableError(`The link "${link}" is not a web address.`);
    if (data.imageSource === "url" && !isWebUrl(imageUrl)) {
        throw new NonRetriableError(imageUrl ? `The image link "${imageUrl}" is not a web address.` : "The image link is empty.");
    }
    if (data.imageSource === "upload" && !upload) throw new NonRetriableError("Upload an image, or turn the image off.");

    const hasImage = Boolean(imageUrl || upload);
    const kind = hasImage ? "photo" : link ? "link" : "text";
    // A photo post has no separate link field, so the link goes at the end of the text.
    const text = kind === "photo" && link ? [message, link].filter(Boolean).join("\n\n") : message;
    if (!text && !hasImage) throw new NonRetriableError("The post is empty. Write a message, or add a link or an image.");
    if (text.length > FACEBOOK_MAX_CHARS) throw new NonRetriableError(`The post is ${text.length.toLocaleString()} characters; Facebook allows ${FACEBOOK_MAX_CHARS.toLocaleString()}.`);

    const owner = await step.run(`facebook-owner-${nodeId}`, () =>
        prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true } }),
    );
    if (!owner) throw new NonRetriableError("Workflow was not found.");

    // Recorded before posting, so a failed post still shows what was attempted.
    const planned = { platform: "facebook", account: data.pageName || pageId, accountId: pageId, kind, text, link: link || undefined, media: imageUrl || upload?.name };
    report?.({ input: planned });

    const posted = await step.run(`facebook-post-${nodeId}`, async () => {
        try {
            const page = await getPageWithToken(owner.userId, pageId, data.credentialId || undefined);
            let postId: string;
            if (kind === "photo") {
                let form: FormData | undefined;
                if (upload) {
                    const [file] = await getUploadedFiles(owner.userId, [upload.id]);
                    if (!file.mimeType.startsWith("image/")) throw new MetaApiError(`${file.fileName} is not an image.`);
                    form = new FormData();
                    form.set("source", new Blob([new Uint8Array(file.content)], { type: file.mimeType }), file.fileName);
                }
                const result = await graph<{ id: string; post_id?: string }>(`${page.pageId}/photos`, {
                    method: "POST",
                    token: page.accessToken,
                    appSecret: page.appSecret,
                    form,
                    params: { url: upload ? undefined : imageUrl, message: text || undefined },
                    timeoutMs: 120_000,
                });
                postId = result.post_id ?? result.id;
            } else {
                const result = await graph<{ id: string }>(`${page.pageId}/feed`, {
                    method: "POST",
                    token: page.accessToken,
                    appSecret: page.appSecret,
                    params: { message: text || undefined, link: link || undefined },
                });
                postId = result.id;
            }
            const details = await graph<{ permalink_url?: string }>(postId, { token: page.accessToken, appSecret: page.appSecret, params: { fields: "permalink_url" } })
                .catch(() => ({ permalink_url: undefined }));
            return { posted: true, postId, url: details.permalink_url ?? `https://www.facebook.com/${postId}`, pageId: page.pageId, pageName: page.name, kind };
        } catch (error) {
            // Never retried: if the post did go through, a retry would publish it twice.
            throw new NonRetriableError(errorText(error, "Could not post to Facebook."), { cause: error });
        }
    });

    report?.({ input: { ...planned, account: posted.pageName, url: posted.url, postId: posted.postId, posted: true } });
    return { ...context, [variableName]: posted };
}
