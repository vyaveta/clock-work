import { NonRetriableError } from "inngest";
import prisma from "@/lib/db";
import type { NodeExecutor } from "@/features/executions/types";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { delayMs, delayProblem, describeDelay, toDelayData, type DelayData } from "./config";

/**
 * Delay: pauses the run, then hands the data on unchanged.
 *
 * The wait is an Inngest `step.sleep`, so it is durable and free: no code runs and nothing is
 * billed while the run sleeps, and a restart or deploy doesn't lose it. Inngest wakes the run
 * when the time is up and replays it; the steps before the Delay are not run again, because
 * their results are saved, and the sleep itself counts as done, so the run carries on from here.
 * See documentation/DELAY_AND_IF_ELSE_NODES.md.
 */
export const delayExecutor: NodeExecutor<Partial<DelayData>> = ({ data, nodeId, context, step, report, workflowId }) =>
    // The node shows as running in the editor for the whole wait.
    withNodeStatus(step, nodeId, "The delay could not finish", async () => {
        const config = toDelayData(data);
        const problem = delayProblem(config);
        // Bad settings won't get better on a retry.
        if (problem) throw new NonRetriableError(`Delay: ${problem}`);

        report?.({ input: { waited: describeDelay(config) } });
        // The step id is fixed per node, so on replays Inngest recognises this wait as finished.
        await step.sleep(`delay-${nodeId}`, delayMs(config));

        // A run keeps the steps it planned at the start, and deleting a workflow keeps its run
        // history, so a waiting run would otherwise carry on (and send emails or posts) for a
        // workflow that is gone, or for an owner banned in the meantime. The answer is saved in a
        // step, so replays agree with it.
        const workflow = await step.run(`delay-${nodeId}-check`, () => prisma.workFlow.findUnique({
            where: { id: workflowId },
            select: { user: { select: { banned: true } } },
        }));
        if (!workflow) throw new NonRetriableError("Delay: The workflow was deleted during the wait, so the run stopped here.");
        if (workflow.user.banned) throw new NonRetriableError("Delay: This workflow's owner was banned during the wait, so the run stopped here.");
        return context;
    });
