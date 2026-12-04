import type { NodeExecutor } from "@/features/executions/types";
import { googleSheetsChannel } from "@/inngest/channels/google-sheets";

export const googleSheetsTriggerExecutor: NodeExecutor = async ({ nodeId, context, step }) => {
    await step.realtime.publish(`status-success-${nodeId}`, googleSheetsChannel({ name: nodeId }).status, { nodeId, status: "success" });
    return context;
};
