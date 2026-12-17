import { NonRetriableError } from "inngest";
import { deliver } from "@/features/chat/server/deliver";
import { attemptSlack, loadWebhook } from "@/features/chat/server/send";
import { SLACK_MAX_CHARS, toSlackText } from "@/features/chat/slack";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import type { NodeExecutor, NodeExecutorParams } from "@/features/executions/types";
import { fill } from "@/features/meta/server/template";
import { slackProblem, toSlackData, type SlackMessageData } from "./config";

type Params = NodeExecutorParams<Partial<SlackMessageData>>;

/**
 * Send to Slack: posts a message through a saved webhook. Everything that can be checked is checked
 * before the call, and a message is only tried again when Slack said to slow down (so it cannot be
 * posted twice). See documentation/DISCORD_AND_SLACK_NODES.md.
 */
export const slackMessageExecutor: NodeExecutor<Partial<SlackMessageData>> = (params) =>
    withNodeStatus(params.step, params.nodeId, "Could not send to Slack", () => send(params));

async function send({ data, nodeId, workflowId, context, step, report }: Params) {
    const config = toSlackData(data);
    // Bad settings won't get better on a retry.
    const problem = slackProblem(config);
    if (problem) throw new NonRetriableError(`Send to Slack: ${problem.message}`);

    const filled = fill(config.message, context);
    if (!filled) throw new NonRetriableError("Send to Slack: The message is empty. Write the text, or insert a variable that holds it.");
    const text = toSlackText(filled, { markdown: config.markdown, mentions: config.allowMentions });
    if (text.length > SLACK_MAX_CHARS) {
        throw new NonRetriableError(`Send to Slack: The message is ${text.length.toLocaleString()} characters; Slack allows ${SLACK_MAX_CHARS.toLocaleString()}.`);
    }

    // Recorded before sending, so a failed send still shows what was attempted.
    report?.({ input: { message: text, markdown: config.markdown, pings: config.allowMentions } });

    // The webhook is read inside the step and never returned from it: what a step returns is kept by Inngest.
    await deliver(step, `slack-send-${nodeId}`, async () => {
        const url = await loadWebhook("SLACK_WEBHOOK", workflowId, config.credentialId);
        return attemptSlack(url, text);
    });

    return { ...context, [config.variableName]: { sent: true } };
}
