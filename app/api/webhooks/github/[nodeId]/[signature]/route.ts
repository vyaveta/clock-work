import { NextResponse } from "next/server";
import { inngest } from "@/inngest/client";
import prisma from "@/lib/db";
import { NodeType } from "@/lib/generated/prisma/enums";
import { verifyNodeSignature } from "@/lib/webhooks/signature";
import { countCall } from "@/features/triggers/webhook-trigger/request";
import { checkExecutionAllowed } from "@/lib/execution-limits";
import { limitMessage, retryAfterSeconds } from "@/features/executions/limits";
import { classifyGithubEvent, pushMatchesBranch, slimGithubEvent, toGithubTriggerData } from "@/features/github/config";

/**
 * The address of a GitHub trigger: /api/webhooks/github/<node id>/<signature>, pasted into a repository's
 * webhook settings. A delivery starts the trigger's workflow, with a small summary of it in `github`, when it
 * is one of the events the trigger was set to. Everything else is answered with 200 and ignored, so GitHub
 * does not show it as failed. The signature is the only credential. See documentation/GITHUB_NODES.md.
 */

type Context = { params: Promise<{ nodeId: string; signature: string }> };

/** GitHub sends up to 25 MB; a delivery bigger than this is turned away, as no workflow needs it. */
const MAX_BYTES = 5_000_000;

const reply = (body: Record<string, unknown>, status: number, headers: Record<string, string> = {}) =>
    NextResponse.json(body, { status, headers });

export async function POST(request: Request, { params }: Context) {
    const { nodeId, signature } = await params;
    if (!verifyNodeSignature(nodeId, signature)) return reply({ success: false, error: "Unauthorized" }, 401);

    const calls = countCall(`github:${nodeId}`);
    if (!calls.allowed) return reply({ success: false, error: "Too many deliveries. Try again in a moment." }, 429, { "Retry-After": String(calls.retryAfter) });

    const type = request.headers.get("x-github-event") ?? "";
    if (!type) return reply({ success: false, error: "This address is for GitHub webhooks." }, 400);
    if (type === "ping") return reply({ success: true, message: "Connected." }, 200);

    try {
        const length = Number(request.headers.get("content-length") ?? 0);
        if (length > MAX_BYTES) return reply({ success: true, ignored: "Too large" }, 200);
        const raw = await request.text();
        if (raw.length > MAX_BYTES) return reply({ success: true, ignored: "Too large" }, 200);

        let payload: unknown;
        try {
            payload = JSON.parse(raw);
        } catch {
            return reply({ success: false, error: "The delivery is not JSON. Set the webhook's content type to application/json." }, 400);
        }

        const node = await prisma.node.findUnique({ where: { id: nodeId }, select: { type: true, data: true, workflowId: true, workflow: { select: { userId: true } } } });
        // The trigger was deleted, or the workflow was saved without it.
        if (!node || node.type !== NodeType.GITHUB_TRIGGER) return reply({ success: false, error: "This webhook doesn't exist any more." }, 404);

        const key = classifyGithubEvent(type, payload);
        const settings = toGithubTriggerData(node.data);
        // Not one of the events this trigger knows, not one it was set to, or a push to another branch.
        if (!key || (settings.events.length && !settings.events.includes(key)) || (key === "push" && !pushMatchesBranch(payload, settings.branch))) {
            return reply({ success: true, ignored: "Not an event this trigger is set to" }, 200);
        }

        // GitHub learns at once when the owner has no executions left. The run is checked again when it starts.
        const hit = await checkExecutionAllowed(node.workflow.userId);
        if (hit) {
            const now = new Date();
            return reply({ success: false, error: limitMessage(hit, now) }, 429, { "Retry-After": String(retryAfterSeconds(hit, now)) });
        }

        await inngest.send({
            name: "workflow/execute",
            data: {
                workflowId: node.workflowId,
                triggerNodeId: nodeId,
                initialData: { github: slimGithubEvent(key, type, payload, request.headers.get("x-github-delivery") ?? "") },
            },
        });
        return reply({ success: true, message: "Workflow started." }, 202);
    } catch (error) {
        console.error("github webhook error", error);
        return reply({ success: false, error: "Failed to start the workflow." }, 500);
    }
}
