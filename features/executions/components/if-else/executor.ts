import { NonRetriableError } from "inngest";
import type { NodeExecutor } from "@/features/executions/types";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { FALSE_OUTPUT, TRUE_OUTPUT, ifElseProblem, toIfElseData, type IfElseData } from "./config";
import { evaluateIfElse } from "./evaluate";

/**
 * If/Else: checks its conditions against the run's data and picks the True or False output.
 *
 * It hands the data on unchanged. Which way the run goes is told to the workflow runner through
 * `selectOutput`; the runner then follows only the connections from that output, so the steps on
 * the other branch (and the ones after them) are skipped. See inngest/functions.ts and
 * documentation/DELAY_AND_IF_ELSE_NODES.md.
 */
export const ifElseExecutor: NodeExecutor<Partial<IfElseData>> = ({ data, nodeId, context, step, report, selectOutput }) =>
    withNodeStatus(step, nodeId, "Could not check the conditions", async () => {
        const config = toIfElseData(data);
        const problem = ifElseProblem(config);
        if (problem) throw new NonRetriableError(`If/Else: ${problem}`);

        // Checked inside a step, so the answer is saved. Inngest replays the run after every step
        // (and after a Delay wakes it); a saved answer means a replay takes the same branch even
        // when a condition like "is after now" would come out differently by then.
        const outcome = await step.run(`if-else-${nodeId}`, () => evaluateIfElse(config, context));

        report?.({
            input: {
                result: outcome.result ? "True" : "False",
                match: outcome.match === "all" ? "All conditions must be met" : "Any condition is enough",
                conditions: outcome.conditions,
            },
        });
        selectOutput?.(outcome.result ? TRUE_OUTPUT : FALSE_OUTPUT);
        return context;
    });
