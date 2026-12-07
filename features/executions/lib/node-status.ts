import { httpRequestChannel } from "@/inngest/channels/http-request";
import { inngest } from "@/inngest/client";
import type { StepTools } from "../types";

/** Shows loading, success or error on the node in the editor while `work` runs. */
export async function withNodeStatus<T>(step: StepTools, nodeId: string, fallbackError: string, work: () => Promise<T>) {
    const channel = httpRequestChannel({ name: nodeId });
    await step.realtime.publish(`status-loading-${nodeId}`, channel.status, { nodeId, status: "loading" });
    try {
        const result = await work();
        await step.realtime.publish(`status-success-${nodeId}`, channel.status, { nodeId, status: "success" });
        return result;
    } catch (error) {
        await inngest.realtime.publish(channel.status, { nodeId, status: "error", error: error instanceof Error ? error.message : fallbackError });
        throw error;
    }
}
