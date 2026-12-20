import type { NodeExecutor } from "@/features/executions/types";
import { githubTriggerChannel } from "@/inngest/channels/github-trigger";

/**
 * GitHub trigger: the run already started with what GitHub sent (`github` in the data, set by
 * app/api/webhooks/github), so this node only shows its status and hands the data on.
 */
export const githubTriggerExecutor: NodeExecutor<Record<string, unknown>> = async ({ nodeId, context, step }) => {
    const channel = githubTriggerChannel({ name: nodeId });

    try {
        await step.realtime.publish(`status-loading-${nodeId}`, channel.status, { nodeId, status: "loading" });
        const result = await step.run(`github-trigger-${nodeId}`, async () => context);
        await step.realtime.publish(`status-success-${nodeId}`, channel.status, { nodeId, status: "success" });
        return result;
    } catch (error) {
        await step.realtime.publish(`status-error-${nodeId}`, channel.status, {
            nodeId,
            status: "error",
            error: error instanceof Error ? error.message : "Unknown error",
        });
        throw error;
    }
};
