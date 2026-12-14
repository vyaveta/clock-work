import "server-only";
import { APPROVAL_EVENT, MAX_COMMENT, MAX_CONTENT } from "@/features/executions/components/approval/config";
import { inngest } from "@/inngest/client";
import prisma from "@/lib/db";
import { ApprovalStatus, ExecutionStatus } from "@/lib/generated/prisma/enums";
import { hashToken } from "./token";

/**
 * The requests Approval steps make, as people see and answer them. The database holds each answer;
 * the event sent afterwards only wakes the waiting run. See documentation/APPROVAL_NODE.md.
 */

const VIEW = {
    id: true, title: true, details: true, content: true, editable: true, status: true, finalContent: true,
    comment: true, decidedVia: true, decidedAt: true, expiresAt: true, createdAt: true, executionId: true,
    scope: true, emailedTo: true, workflowId: true, workflow: { select: { name: true } },
} as const;

/** A request whose time is up reads as expired, even before its run has noted it. */
const current = <T extends { status: ApprovalStatus; expiresAt: Date }>(request: T) =>
    request.status === ApprovalStatus.PENDING && request.expiresAt <= new Date() ? { ...request, status: ApprovalStatus.EXPIRED } : request;

const open = (userId: string) => ({ userId, status: ApprovalStatus.PENDING, expiresAt: { gt: new Date() } });

export async function listApprovals(userId: string) {
    const [pending, recent] = await Promise.all([
        prisma.approval.findMany({ where: open(userId), orderBy: { createdAt: "desc" }, take: 100, select: VIEW }),
        prisma.approval.findMany({
            where: { userId, OR: [{ status: { not: ApprovalStatus.PENDING } }, { expiresAt: { lte: new Date() } }] },
            orderBy: { createdAt: "desc" },
            take: 30,
            select: VIEW,
        }),
    ]);
    return { pending, recent: recent.map(current) };
}

export type ApprovalItem = Awaited<ReturnType<typeof listApprovals>>["pending"][number];

export const countPendingApprovals = (userId: string) => prisma.approval.count({ where: open(userId) });

/** The request an emailed link points to, or null. */
export async function findApprovalByToken(token: string) {
    if (!token || token.length > 200) return null;
    const request = await prisma.approval.findUnique({ where: { tokenHash: hashToken(token) }, select: VIEW });
    return request && current(request);
}

/** Why an answer was not taken, in words for the person answering. */
export class DecisionError extends Error {}

const closedReason = (status: ApprovalStatus, expiresAt: Date) => {
    if (status === ApprovalStatus.APPROVED) return "This was already approved.";
    if (status === ApprovalStatus.REJECTED) return "This was already rejected.";
    if (status === ApprovalStatus.CANCELLED) return "This request was withdrawn, so there is nothing to answer.";
    if (status === ApprovalStatus.EXPIRED || expiresAt <= new Date()) return "The time to answer this has passed.";
    return null;
};

export type Answer = {
    approve: boolean;
    /** The text after the approver's edits. Used only if the step allows editing. */
    content?: string;
    comment?: string;
};

/**
 * Records an answer and wakes the run. `where` says whose request may be answered: the signed-in
 * user's own, or the one a link's token names.
 */
export async function decideApproval(where: { id: string; userId: string } | { tokenHash: string }, answer: Answer, via: "app" | "email") {
    const request = await prisma.approval.findFirst({
        where,
        select: { id: true, status: true, editable: true, content: true, expiresAt: true, executionId: true },
    });
    if (!request) throw new DecisionError("This request no longer exists. Its workflow may have been deleted.");
    const closed = closedReason(request.status, request.expiresAt);
    if (closed) throw new DecisionError(closed);
    if (request.executionId) {
        const run = await prisma.execution.findUnique({ where: { id: request.executionId }, select: { status: true } });
        if (run && run.status !== ExecutionStatus.RUNNING) throw new DecisionError("The run this belongs to has ended, so there is nothing left to approve.");
    }

    const comment = answer.comment?.trim() || null;
    const content = answer.approve && request.editable && answer.content !== undefined ? answer.content : request.content;
    if (comment && comment.length > MAX_COMMENT) throw new DecisionError(`Keep the comment under ${MAX_COMMENT.toLocaleString()} characters.`);
    if (content && content.length > MAX_CONTENT) throw new DecisionError(`Keep the text under ${MAX_CONTENT.toLocaleString()} characters.`);

    const status = answer.approve ? ApprovalStatus.APPROVED : ApprovalStatus.REJECTED;
    const decidedAt = new Date();
    // Only a request that is still open changes, so of two answers the first one counts.
    const { count } = await prisma.approval.updateMany({
        where: { id: request.id, status: ApprovalStatus.PENDING, expiresAt: { gt: decidedAt } },
        data: { status, finalContent: answer.approve ? content : null, comment, decidedVia: via, decidedAt },
    });
    if (!count) {
        const now = await prisma.approval.findUnique({ where: { id: request.id }, select: { status: true, expiresAt: true } });
        throw new DecisionError((now && closedReason(now.status, now.expiresAt)) || "This request can no longer be answered.");
    }

    try {
        await inngest.send({ name: APPROVAL_EVENT, data: { approvalId: request.id } });
    } catch (error) {
        console.error("Could not wake the run for an approval", error);
        // Reopened, so it can be answered again once the workflow engine is reachable.
        await prisma.approval.updateMany({
            where: { id: request.id, status, decidedAt },
            data: { status: ApprovalStatus.PENDING, finalContent: null, comment: null, decidedVia: null, decidedAt: null },
        });
        throw new DecisionError("The workflow engine couldn't be reached, so your answer wasn't sent. Try again.");
    }
    return { status };
}
