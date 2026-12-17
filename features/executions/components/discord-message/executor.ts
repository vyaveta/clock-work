import { NonRetriableError } from "inngest";
import { DISCORD_MAX_PARTS, DISCORD_NAME_MAX, splitForDiscord } from "@/features/chat/discord";
import { clip } from "@/features/chat/failure";
import { deliver } from "@/features/chat/server/deliver";
import { attemptDiscord, loadWebhook, type Delivered } from "@/features/chat/server/send";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import type { NodeExecutor, NodeExecutorParams } from "@/features/executions/types";
import { fill, isWebUrl } from "@/features/meta/server/template";
import { discordProblem, toDiscordData, type DiscordMessageData } from "./config";

type Params = NodeExecutorParams<Partial<DiscordMessageData>>;

/**
 * Send to Discord: posts a message through a saved webhook. Everything that can be checked is checked
 * before the first call, and a message is only tried again when Discord said to slow down (so it cannot
 * be posted twice). See documentation/DISCORD_AND_SLACK_NODES.md.
 */
export const discordMessageExecutor: NodeExecutor<Partial<DiscordMessageData>> = (params) =>
    withNodeStatus(params.step, params.nodeId, "Could not send to Discord", () => send(params));

async function send({ data, nodeId, workflowId, context, step, report }: Params) {
    const config = toDiscordData(data);
    // Bad settings won't get better on a retry.
    const problem = discordProblem(config);
    if (problem) throw new NonRetriableError(`Send to Discord: ${problem.message}`);

    const text = fill(config.message, context);
    if (!text) throw new NonRetriableError("Send to Discord: The message is empty. Write the text, or insert a variable that holds it.");
    const name = fill(config.senderName, context);
    if (name.length > DISCORD_NAME_MAX) throw new NonRetriableError(`Send to Discord: The sender name is ${name.length} characters; Discord allows ${DISCORD_NAME_MAX}.`);
    const avatar = fill(config.avatarUrl, context);
    if (avatar && !isWebUrl(avatar)) throw new NonRetriableError(`Send to Discord: The picture link "${clip(avatar, 60)}" is not a web address.`);

    const parts = splitForDiscord(text);
    if (parts.length > DISCORD_MAX_PARTS) {
        throw new NonRetriableError(`Send to Discord: The message is ${text.length.toLocaleString()} characters, which needs ${parts.length} messages. Up to ${DISCORD_MAX_PARTS} are sent: shorten it.`);
    }

    // Recorded before sending, so a failed send still shows what was attempted.
    report?.({ input: { message: text, sender: name || undefined, parts: parts.length, pings: config.allowMentions } });

    let first: Delivered | undefined;
    for (const [index, content] of parts.entries()) {
        try {
            // The webhook is read inside the step and never returned from it: what a step returns is kept by Inngest.
            const delivered = await deliver(step, `discord-send-${nodeId}${index ? `-part-${index + 1}` : ""}`, async () => {
                const url = await loadWebhook("DISCORD_WEBHOOK", workflowId, config.credentialId);
                return attemptDiscord(url, { content, name: name || undefined, avatar: avatar || undefined, mentions: config.allowMentions });
            });
            first ??= delivered;
        } catch (error) {
            if (index > 0 && error instanceof Error) {
                throw new NonRetriableError(`${error.message} The first ${index} of ${parts.length} parts were already posted.`, { cause: error });
            }
            throw error;
        }
    }

    return {
        ...context,
        [config.variableName]: { sent: true, messageId: first?.messageId ?? null, channelId: first?.channelId ?? null, parts: parts.length },
    };
}
