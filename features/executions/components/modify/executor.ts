import { NonRetriableError } from "inngest";
import type { NodeExecutor } from "@/features/executions/types";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { isSecretKey } from "@/features/executions/server/history";
import { ModifyError, applyChanges } from "./apply";
import { NOTHING_TO_REMOVE, REMOVED, modifyProblem, toModifyData, type ChangeOutcome, type ModifyData } from "./config";

/** What the history shows for a variable that looks like it holds a secret, as it does in the step's Output. */
const hidden = (outcomes: ChangeOutcome[]) => outcomes.map((outcome) =>
    isSecretKey(outcome.variable) && outcome.result !== REMOVED && outcome.result !== NOTHING_TO_REMOVE
        ? { ...outcome, result: "••••••" }
        : outcome);

/**
 * Modify: adds variables to the run's data, or changes the ones already there, one change after
 * another (see apply.ts and documentation/MODIFY_NODE.md). The other steps get the new data.
 *
 * There is no Inngest step in here, on purpose. The result is a pure function of the data the node
 * receives, which Inngest saves, so a replay comes out the same. If/Else needs a step to save its
 * answer because a condition like "is after now" changes with the time; nothing here does. And a
 * step costs one of the ~1,000 a run may use, for every item of a For each loop: the loop's step
 * estimate in inngest/functions.ts knows Modify is free.
 */
export const modifyExecutor: NodeExecutor<Partial<ModifyData>> = ({ data, nodeId, context, step, report }) =>
    withNodeStatus(step, nodeId, "Could not change the variables", async () => {
        const config = toModifyData(data);
        const problem = modifyProblem(config);
        // Bad settings won't get better on a retry.
        if (problem) throw new NonRetriableError(`Modify: ${problem}`);

        try {
            const { context: changed, outcomes } = applyChanges(config.changes, context);
            report?.({ input: { changes: hidden(outcomes) } });
            return changed;
        } catch (error) {
            if (error instanceof ModifyError) {
                // The history shows the changes made before the one that failed.
                report?.({ input: { changes: hidden(error.outcomes) } });
                throw new NonRetriableError(`Modify: ${error.message}`);
            }
            throw error;
        }
    });
