import "server-only";
import { getSession } from "@/lib/auth-utils";
import prisma from "@/lib/db";

/**
 * True when the signed-in user owns this node: it is saved in one of their workflows. The live
 * status token actions mint a token only then, so nobody can follow someone else's runs.
 * A node added in the editor since the last save isn't in the database yet, so it gets false
 * until the workflow is saved.
 */
export async function ownsNode(nodeId: unknown): Promise<boolean> {
    // Server actions can be called directly, with any arguments.
    if (typeof nodeId !== "string" || nodeId.length === 0) return false;
    const session = await getSession();
    if (!session) return false;
    const node = await prisma.node.findFirst({
        where: { id: nodeId, workflow: { userId: session.user.id } },
        select: { id: true },
    });
    return node !== null;
}

/**
 * True when this workflow is saved and belongs to the signed-in user. The webhook addresses of the
 * Google Form, Google Sheets and Stripe triggers are signed for a workflow id only then: the
 * signature in an address is all that protects the trigger, so nobody can ask for one by id.
 */
export async function ownsWorkflow(workflowId: unknown): Promise<boolean> {
    // Server actions can be called directly, with any arguments.
    if (typeof workflowId !== "string" || workflowId.length === 0) return false;
    const session = await getSession();
    if (!session) return false;
    const workflow = await prisma.workFlow.findFirst({
        where: { id: workflowId, userId: session.user.id },
        select: { id: true },
    });
    return workflow !== null;
}
