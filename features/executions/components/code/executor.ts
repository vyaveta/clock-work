import { NonRetriableError } from "inngest";
import type { NodeExecutor } from "@/features/executions/types";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { codeErrorText, codeProblem, toCodeData, type CodeData } from "./config";
import { runUserCode, type SandboxResult } from "./sandbox";

/**
 * Code: runs the user's JavaScript on the data from the earlier steps, in a sandbox (sandbox.ts), and saves
 * what it returns as a variable. See documentation/CODE_NODE.md.
 *
 * The run is inside an Inngest step because code may read the clock or use chance: a replay has to get the saved
 * answer, not a new one. A mistake in the code is part of that answer and is not retried; only an engine that
 * would not start is.
 */
export const codeExecutor: NodeExecutor<Partial<CodeData>> = ({ data, nodeId, context, step, report }) =>
    withNodeStatus(step, nodeId, "Could not run the code", async () => {
        const config = toCodeData(data);
        const problem = codeProblem(config);
        // Bad settings won't get better on a retry.
        if (problem) throw new NonRetriableError(`Code: ${problem}`);

        const outcome = await step.run(`code-${nodeId}`, () => runUserCode(config.code, context)) as SandboxResult;
        // The code itself is already shown under the step's Settings.
        if (outcome.logs.length) report?.({ input: { console: outcome.logs } });
        if (!outcome.ok) throw new NonRetriableError(`Code: ${codeErrorText(outcome.error)}`);
        return { ...context, [config.variableName]: outcome.result };
    });
