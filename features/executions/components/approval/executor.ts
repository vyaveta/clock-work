import { randomUUID } from "node:crypto";
import Handlebars from "handlebars";
import { NonRetriableError } from "inngest";
import { approvalUrl, newToken } from "@/features/approvals/server/token";
import { checkWorkflowSend, recordWorkflowSend } from "@/features/campaigns/server/send-guard";
import { sendGmailMessage } from "@/features/executions/components/gmail-send/executor";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { RunStoppedError } from "@/features/executions/lib/run-stopped";
import type { NodeExecutor } from "@/features/executions/types";
import { inngest } from "@/inngest/client";
import prisma from "@/lib/db";
import {
    APPROVAL_EVENT, APPROVED_OUTPUT, MAX_CONTENT, MAX_DETAILS, MAX_TITLE, REJECTED_OUTPUT,
    approvalProblem, timeoutOf, toApprovalData, type ApprovalData, type ApprovalResult,
} from "./config";
import { approvalEmail } from "./email";

Handlebars.registerHelper("json", (value: unknown) => new Handlebars.SafeString(JSON.stringify(value, null, 2)));

const fail = (message: string) => new NonRetriableError(`Approval: ${message}`);
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * Approval: the run stops here until someone approves or rejects, in the app or from an emailed
 * link, then goes on down the matching output. No answer in time counts as not approved.
 *
 * The wait is an Inngest `step.waitForEvent`, so like a Delay it costs nothing while it lasts and
 * survives restarts of the app. The answer itself lives in the `approval` table; the event only
 * wakes the run.
 * See documentation/APPROVAL_NODE.md.
 */
export const approvalExecutor: NodeExecutor = (params) =>
    // The node shows as running in the editor for the whole wait.
    withNodeStatus(params.step, params.nodeId, "The approval step failed", async () => {
        const { data, nodeId, workflowId, context, step, report, selectOutput, executionId, scope = "" } = params;
        const config = toApprovalData(data);
        const problem = approvalProblem(config);
        // Bad settings won't get better on a retry.
        if (problem) throw fail(problem.message);

        const fill = (template: string) => (template ? Handlebars.compile(template, { noEscape: true })(context).trim() : "");
        const title = clip(fill(config.title).replace(/\s+/g, " ") || "Approval needed", MAX_TITLE);
        const details = clip(fill(config.details), MAX_DETAILS);
        const content = fill(config.content);
        if (content.length > MAX_CONTENT) throw fail(`The text to review is ${content.length.toLocaleString()} characters long. The limit is ${MAX_CONTENT.toLocaleString()}.`);
        const timeout = timeoutOf(config.expiresIn);
        // Cut short for the history, so a loop item's record stays small enough to keep the decision readable.
        const input = { title, ...(details ? { details: clip(details, 1_000) } : {}), ...(content ? { content: clip(content, 2_000) } : {}), waitsUpTo: timeout.label };
        report?.({ input });

        // The request's id is saved first, so the wait can be set up for it before anyone is asked.
        const request = await step.run(`approval-${nodeId}-plan`, async () => {
            const workflow = await prisma.workFlow.findUnique({ where: { id: workflowId }, select: { name: true, userId: true } });
            if (!workflow) throw fail("The workflow was not found.");
            return { id: randomUUID(), userId: workflow.userId, workflowName: workflow.name };
        });

        // Together, so the run is already listening when the request appears: even an instant answer is caught.
        const [, opened] = await Promise.all([
            step.waitForEvent(`approval-${nodeId}-wait`, { event: APPROVAL_EVENT, timeout: config.expiresIn, if: `async.data.approvalId == "${request.id}"` }),
            step.run(`approval-${nodeId}-open`, () => openRequest({
                ...request, workflowId, executionId, nodeId, scope, config, title, details, content,
            })),
        ]);
        if (opened.email) report?.({ email: opened.email });
        if (opened.error) throw fail(opened.error);

        const result = await step.run(`approval-${nodeId}-result`, () => closeRequest(request.id, workflowId));
        if ("stopped" in result) throw new RunStoppedError(`Approval: ${result.stopped}`);
        selectOutput?.(result.approved ? APPROVED_OUTPUT : REJECTED_OUTPUT);
        report?.({ input: { ...input, decision: result.decision } });
        return { ...context, [config.variableName]: result };
    });

type Opened = {
    /** The email as recorded in the history: without the private link. */
    email?: { to: string; subject: string; body: string };
    /** Why nobody could be asked. */
    error?: string;
};

/**
 * Saves the request, which puts it on the Approvals page, and emails the link if the step asks for
 * that. It never throws: a failed step would only surface once the wait had timed out, days later.
 * Instead it withdraws the request, wakes the run, and hands back the reason.
 */
async function openRequest({ id, userId, workflowId, workflowName, executionId, nodeId, scope, config, title, details, content }: {
    id: string;
    userId: string;
    workflowId: string;
    workflowName: string;
    executionId?: string | null;
    nodeId: string;
    scope: string;
    config: ApprovalData;
    title: string;
    details: string;
    content: string;
}): Promise<Opened> {
    let email: Opened["email"];
    try {
        const timeout = timeoutOf(config.expiresIn);
        const owner = config.sendEmail ? await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, name: true } }) : null;
        const to = owner ? config.approverEmail || owner.email : null;
        const link = to ? newToken() : null;
        const fields = {
            title,
            details: details || null,
            content: content || null,
            editable: config.editable && Boolean(content),
            tokenHash: link?.hash ?? null,
            emailedTo: to,
            expiresAt: new Date(Date.now() + timeout.ms),
        };
        // An upsert, because Inngest may run a step again if it could not save the first result.
        await prisma.approval.upsert({
            where: { id },
            create: { id, userId, workflowId, executionId: executionId ?? null, nodeId, scope, ...fields },
            update: fields,
        });
        if (owner && to && link) {
            const forOwner = to.toLowerCase() === owner.email.toLowerCase();
            const compose = (url: string) => approvalEmail({
                workflow: workflowName, title, details, content, link: url, waits: timeout.label, from: forOwner ? undefined : owner.name || owner.email,
            });
            const message = compose(approvalUrl(link.token));
            email = { to, ...compose("[private approval link]") };
            // Mail to other people follows the sending rules. See "Job emails" in README.md.
            const rules = forOwner ? null : await checkWorkflowSend(userId, to);
            if (rules?.block) throw new Error(`Not sent to ${to}. ${rules.block}`);
            await sendGmailMessage(userId, to, message.subject, message.body);
            // The message has gone, so a failure to note it must not withdraw the request.
            if (rules?.contact) await recordWorkflowSend(userId, { email: to, company: rules.contact.company })
                .catch((error) => console.error("Could not note the job email", error));
        }
        return { email };
    } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        await prisma.approval.updateMany({ where: { id, status: "PENDING" }, data: { status: "CANCELLED", decidedAt: new Date() } })
            .catch((failed) => console.error("Could not withdraw the approval request", failed));
        await inngest.send({ name: APPROVAL_EVENT, data: { approvalId: id } })
            .catch((failed) => console.error("Could not stop waiting for the approval request", failed));
        return { email, error: config.sendEmail ? `The request could not be emailed. ${reason}` : reason };
    }
}

/** Reads how the request ended. A request still open when the wait ends has had no answer in time. */
async function closeRequest(id: string, workflowId: string): Promise<ApprovalResult | { stopped: string }> {
    await prisma.approval.updateMany({ where: { id, status: "PENDING" }, data: { status: "EXPIRED", decidedAt: new Date() } });
    const request = await prisma.approval.findUnique({ where: { id } });
    // A run keeps the steps it planned at the start, so a waiting run would otherwise carry on (and
    // send emails or posts) for a workflow that is gone, or for an owner banned in the meantime.
    const workflow = await prisma.workFlow.findUnique({ where: { id: workflowId }, select: { user: { select: { banned: true } } } });
    if (!request || !workflow) return { stopped: "The workflow was deleted during the wait, so the run stopped here." };
    if (workflow.user.banned) return { stopped: "This workflow's owner was banned during the wait, so the run stopped here." };

    const decision = request.status === "APPROVED" ? "approved" : request.status === "REJECTED" ? "rejected" : "expired";
    const approved = decision === "approved";
    return {
        approved,
        decision,
        text: (approved ? request.finalContent ?? request.content : request.content) ?? "",
        comment: request.comment ?? "",
        decidedAt: (request.decidedAt ?? new Date()).toISOString(),
    };
}
