import { NextRequest, NextResponse } from "next/server";
import { inngest } from "@/inngest/client";
import { verifyWebhookSignature } from "@/lib/webhooks/signature";

/**
 * Called by the sheet's Apps Script after a change. It only asks for an immediate
 * check: rows are still read with the owner's Google account, so nothing in the
 * request body is trusted or used.
 */
export async function POST(request: NextRequest) {
    const url = new URL(request.url);
    const workflowId = url.searchParams.get("workflowId");
    if (!workflowId) {
        return NextResponse.json({ success: false, error: "Workflow id is required" }, { status: 400 });
    }
    try {
        if (!verifyWebhookSignature(workflowId, url.searchParams.get("sig") ?? "")) {
            return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
        }
        await inngest.send({ name: "sheets/changed", data: { workflowId } });
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("google sheets webhook error", error);
        return NextResponse.json({ success: false, error: "Failed to process the sheet change" }, { status: 500 });
    }
}
