import prisma from "@/lib/db";
import { ExecutionStatus } from "@/lib/generated/prisma/enums";
import { finishExecution } from "@/features/executions/server/history";
import { inngest } from "./client";

/**
 * Closes history rows for runs that ended without reaching their own finish step:
 * cancelled from the dashboard, or failed outside the node loop. Rows that already
 * finished are left alone.
 */
export const closeExecutionHistory = inngest.createFunction(
    {
        id: "close-execution-history",
        name: "Execution history: close cancelled or failed runs",
        triggers: [{ event: "inngest/function.failed" }, { event: "inngest/function.cancelled" }],
    },
    async ({ event, step }) => {
        const data = event.data as { run_id?: string; error?: { message?: string } };
        if (!data.run_id) return { skipped: true };
        const runId = data.run_id;
        return step.run("close-execution", async () => {
            const execution = await prisma.execution.findUnique({ where: { inngestRunId: runId }, select: { status: true } });
            if (!execution || execution.status !== ExecutionStatus.RUNNING) return { skipped: true };
            const cancelled = event.name === "inngest/function.cancelled";
            await finishExecution(runId, {
                status: cancelled ? ExecutionStatus.CANCELLED : ExecutionStatus.FAILED,
                error: cancelled ? "The run was cancelled." : data.error?.message ?? "The run failed.",
            });
            return { closed: true };
        });
    },
);
