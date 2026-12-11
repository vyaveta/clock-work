import { NonRetriableError } from "inngest";
import type { NodeExecutor } from "@/features/executions/types";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { GMAIL_READ_SCOPE } from "@/features/executions/components/google-sheets/scope";
import { getGoogleAccessToken } from "@/features/google/access-token";
import prisma from "@/lib/db";
import { buildSearch, gmailTriggerProblem, parseSenders, senderMatches, toGmailTriggerData } from "./config";
import { getMessage, listMessageIds } from "./gmail-api";
import { parseMessage } from "./parse";

export const gmailTriggerExecutor: NodeExecutor = (params) =>
    withNodeStatus(params.step, params.nodeId, "Could not read the email", async () => {
        const { data, nodeId, workflowId, context, step, report } = params;
        const config = toGmailTriggerData(data);
        // A new email started this run; its details are already in the context.
        if (context[config.variableName]) return context;

        // Started by hand: use the newest email that matches, so the steps after this one can be tried out.
        const problem = gmailTriggerProblem(config);
        if (problem) throw new NonRetriableError(`Gmail trigger: ${problem.message}`);
        report?.({ input: { startedBy: "hand", usingNewestEmailMatching: buildSearch(config) } });

        const email = await step.run(`gmail-trigger-sample-${nodeId}`, async () => {
            const { userId } = await prisma.workFlow.findUniqueOrThrow({ where: { id: workflowId }, select: { userId: true } });
            const token = await getGoogleAccessToken(userId, GMAIL_READ_SCOPE, "Connect Google and allow reading email in the Gmail trigger.");
            const { ids } = await listMessageIds(token, buildSearch(config), { pages: 1, pageSize: 15 });
            const senders = parseSenders(config.mailFrom).valid;
            for (const id of ids) {
                const { email, automatic } = parseMessage(await getMessage(token, id));
                if (senderMatches(email.fromEmail, senders) && !(config.skipAutomatic && automatic)) return email;
            }
            throw new NonRetriableError("No email in your Gmail matches the trigger's filters yet, so there is nothing to run with. Send yourself a test email, or loosen the filters.");
        });
        return { ...context, [config.variableName]: email };
    });
