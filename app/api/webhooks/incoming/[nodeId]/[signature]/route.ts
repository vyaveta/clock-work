import { NextResponse } from "next/server";
import { inngest } from "@/inngest/client";
import prisma from "@/lib/db";
import { NodeType } from "@/lib/generated/prisma/enums";
import { verifyNodeSignature } from "@/lib/webhooks/signature";
import { WEBHOOK_VARIABLE } from "@/features/triggers/webhook-trigger/config";
import { WebhookRequestError, countCall, readWebhookRequest } from "@/features/triggers/webhook-trigger/request";
import { checkExecutionAllowed } from "@/lib/execution-limits";
import { limitMessage, retryAfterSeconds } from "@/features/executions/limits";

/**
 * The address of a Webhook trigger: /api/webhooks/incoming/<node id>/<signature>. Any call to it
 * starts the trigger's workflow, with what the call sent in `webhook`. The signature is the only
 * credential, so the address is the secret; it is made for a saved node by getWebhookUrl.
 * See documentation/LOOP_AND_WEBHOOK_NODES.md.
 */

type Context = { params: Promise<{ nodeId: string; signature: string }> };

// Browsers calling the URL from a web page need these. The address itself is the credential, so any origin may use it.
const CORS_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "*",
};

const reply = (body: Record<string, unknown>, status: number, headers: Record<string, string> = {}) =>
    NextResponse.json(body, { status, headers: { ...CORS_HEADERS, ...headers } });

async function handle(request: Request, { params }: Context) {
    const { nodeId, signature } = await params;
    if (!verifyNodeSignature(nodeId, signature)) {
        return reply({ success: false, error: "Unauthorized" }, 401);
    }

    const calls = countCall(nodeId);
    if (!calls.allowed) {
        return reply(
            { success: false, error: "Too many calls. Try again in a moment." },
            429,
            { "Retry-After": String(calls.retryAfter) },
        );
    }

    try {
        const node = await prisma.node.findUnique({ where: { id: nodeId }, select: { type: true, workflowId: true, workflow: { select: { userId: true } } } });
        // The trigger was deleted, or the workflow was saved without it.
        if (!node || node.type !== NodeType.WEBHOOK_TRIGGER) {
            return reply({ success: false, error: "This webhook doesn't exist any more." }, 404);
        }

        // The caller learns at once when the owner has no executions left. The run is checked again when it starts.
        const hit = await checkExecutionAllowed(node.workflow.userId);
        if (hit) {
            const now = new Date();
            return reply({ success: false, error: limitMessage(hit, now) }, 429, { "Retry-After": String(retryAfterSeconds(hit, now)) });
        }

        const payload = await readWebhookRequest(request);

        await inngest.send({
            name: "workflow/execute",
            data: {
                workflowId: node.workflowId,
                triggerNodeId: nodeId,
                initialData: { [WEBHOOK_VARIABLE]: payload },
            },
        });

        // The workflow runs in the background, so the caller gets its answer straight away.
        return reply({ success: true, message: "Workflow started." }, 202);
    } catch (error) {
        if (error instanceof WebhookRequestError) {
            return reply({ success: false, error: error.message }, error.status);
        }
        console.error("incoming webhook error", error);
        return reply({ success: false, error: "Failed to start the workflow." }, 500);
    }
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;

export function OPTIONS() {
    return new NextResponse(null, { status: 204, headers: { ...CORS_HEADERS, "Access-Control-Max-Age": "86400" } });
}
