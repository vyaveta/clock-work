import { NonRetriableError } from "inngest";
import type { NodeExecutor } from "@/features/executions/types";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { DONE_OUTPUT, MAX_ITEMS, forEachProblem, toForEachData, type ForEachData } from "./config";
import { readList } from "./list";

/**
 * For each: goes through a list and runs the steps on its "Each item" output once per item,
 * then carries on down "Once complete".
 *
 * Reading and checking the list happens here. Running the steps is the workflow runner's job,
 * because only it knows which steps are connected and how to record them: it hands this node
 * `iterate`. Inside the loop the current item is a variable (named by the settings), plus `loop`
 * with its position. Afterwards `loop` holds how it went. See inngest/functions.ts and
 * documentation/LOOP_AND_WEBHOOK_NODES.md.
 */
export const forEachExecutor: NodeExecutor<Partial<ForEachData>> = ({ data, nodeId, context, step, report, selectOutput, iterate }) =>
    // The node shows as running in the editor until the last item is done.
    withNodeStatus(step, nodeId, "The loop could not finish", async () => {
        const config = toForEachData(data);
        const problem = forEachProblem(config);
        // Bad settings won't get better on a retry.
        if (problem) throw new NonRetriableError(`For each: ${problem}`);
        if (!iterate) throw new NonRetriableError("For each: a loop can only run as part of a workflow run.");

        const all = readList(config.items, context);
        if (all.length > MAX_ITEMS) {
            throw new NonRetriableError(
                `For each: the list has ${all.length.toLocaleString()} items, and a loop goes through at most ${MAX_ITEMS.toLocaleString()}. Cut the list down, for example with "Only go through the first".`,
            );
        }
        const items = config.limit ? all.slice(0, config.limit) : all;

        report?.({
            input: {
                items: items.length,
                ...(items.length < all.length ? { listSize: all.length } : {}),
                onItemError: config.onItemError === "stop" ? "Stop the run" : "Skip the item and carry on",
                firstItems: items.slice(0, 3),
            },
        });

        const outcome = await iterate({ items, itemName: config.itemName, onItemError: config.onItemError });

        // Only "Once complete" runs next in the main path; "Each item" was run per item above.
        selectOutput?.(DONE_OUTPUT);
        return {
            ...context,
            loop: {
                total: items.length,
                succeeded: outcome.succeeded,
                failed: outcome.failures.length,
                errors: outcome.failures,
                results: outcome.results,
            },
        };
    });
