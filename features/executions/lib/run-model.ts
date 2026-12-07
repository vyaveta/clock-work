import { generateText, RetryError } from "ai";
import { NonRetriableError } from "inngest";
import type { StepTools } from "@/features/executions/types";

type ModelCall = Parameters<typeof generateText>[0];
type ModelResult = { ok: true; text: string } | { ok: false; error: string };

/** How long one model call may take before it counts as failed. */
const MODEL_TIMEOUT_MS = 60_000;

/** Readable message for a failed call; the AI SDK wraps retried errors in "Failed after N attempts". */
function errorMessage(error: unknown) {
    const cause = RetryError.isInstance(error) ? error.lastError : error;
    if (cause instanceof Error && cause.name === "TimeoutError") return "The model did not answer within 60 seconds.";
    return cause instanceof Error ? cause.message : String(cause);
}

/**
 * Runs one AI model call as an Inngest step and returns its text.
 *
 * The AI SDK already retries busy or overloaded models a couple of times. If the call
 * still fails, the error is returned from the step instead of thrown, so Inngest does
 * not retry it again with long waits; the node fails at once and its "on error" path runs.
 */
export async function runModel(step: StepTools, stepId: string, call: ModelCall) {
    const result = (await step.ai.wrap(stepId, async (input: ModelCall): Promise<ModelResult> => {
        try {
            const { text } = await generateText({ ...input, maxRetries: 2, abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS) });
            return { ok: true, text };
        } catch (error) {
            return { ok: false, error: errorMessage(error) };
        }
    }, call)) as ModelResult;

    if (!result.ok) throw new NonRetriableError(result.error);
    return result.text;
}
