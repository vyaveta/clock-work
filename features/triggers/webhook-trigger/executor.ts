import type { NodeExecutor } from "@/features/executions/types";
import { webhookTriggerChannel } from "@/inngest/channels/webhook-trigger";

/**
 * Webhook trigger: the run already started with what the call sent (`webhook` in the data, set by
 * app/api/webhooks/incoming), so this node only shows its status and hands the data on.
 */
export const webhookTriggerExecutor: NodeExecutor<Record<string, unknown>> = async ({
    nodeId,
    context,
    step,
}) => {
    const channel = webhookTriggerChannel({ name: nodeId });

    try {
        await step.realtime.publish(`status-loading-${nodeId}`, channel.status, {
            nodeId,
            status: "loading",
        });

        const result = await step.run(`webhook-trigger-${nodeId}`, async () => context);

        await step.realtime.publish(`status-success-${nodeId}`, channel.status, {
            nodeId,
            status: "success",
        });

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
