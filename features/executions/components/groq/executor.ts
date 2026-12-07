import type { NodeExecutor } from "@/features/executions/types";
import { groqChannel } from "@/inngest/channels/groq";
import { inngest } from "@/inngest/client";
import { getCredentialValue } from "@/features/credentials/server/get-credential-value";
import prisma from "@/lib/db";
import Handlebars from "handlebars";

import { createGroq } from "@ai-sdk/groq";
import { runModel } from "@/features/executions/lib/run-model";
import { NonRetriableError } from "inngest";

Handlebars.registerHelper("json", (context: unknown) => {
    const stringified = JSON.stringify(context, null, 2)
    const safeStringified = new Handlebars.SafeString(stringified)
    return safeStringified
})

type GroqData = {
    credentialId?: string,
    variableName?: string,
    model?: string,
    systemPrompt?: string,
    userPrompt?: string,
}

export const GroqExecutor: NodeExecutor<GroqData> = async ({
    data,
    nodeId,
    context,
    step,
    workflowId,
    report,
}) => {
    const channel = groqChannel({ name: nodeId });

    try {

        if (!data.variableName) {
            await inngest.realtime.publish(channel.status, {
                nodeId,
                status: "error",
                error: "variable name missing for groq node",
            });

            throw new NonRetriableError("Variable name is not provided for groq node.")
        }
        if (!data.userPrompt) {
            await inngest.realtime.publish(channel.status, {
                nodeId,
                status: "error",
                error: "user prompt missing for groq node",
            });

            throw new NonRetriableError("User prompt is not provided for groq node.")
        }

        await step.realtime.publish(`status-loading-${nodeId}`, channel.status, {
            nodeId,
            status: "loading",
        });


        const systemPrompt = data.systemPrompt ? Handlebars.compile(data.systemPrompt)(context)
            : "You are a helptful assistant."

        const userPrompt = Handlebars.compile(data.userPrompt)(context)

        if (!data.credentialId) {
            throw new NonRetriableError("Choose a Groq credential in the node settings and save the workflow.");
        }

        // Looked up outside step.run so the decrypted key is never stored in Inngest state.
        const { userId } = await prisma.workFlow.findUniqueOrThrow({
            where: { id: workflowId },
            select: { userId: true },
        });
        const credentialValue = await getCredentialValue(data.credentialId, userId, "GROQ");
        if (!credentialValue) {
            throw new NonRetriableError("The Groq credential for this node no longer exists. Choose another one.");
        }

        const modelId = data.model?.trim();
        if (!modelId) {
            throw new NonRetriableError("Choose a Groq model in the node settings before running this workflow.");
        }

        report?.({ input: { model: modelId, systemPrompt, prompt: userPrompt } })

        const groq = createGroq({
            apiKey: credentialValue
        })


        try {

            // A failed call fails this node straight away, so its "on error" path can run.
            const text = await runModel(step, `groq-${nodeId}`, {
                // @ts-ignore -- @ai-sdk/groq types lag behind the ai package
                model: groq(modelId),
                system: systemPrompt,
                prompt: userPrompt,
                experimental_telemetry: {
                    isEnabled: true,
                    recordInputs: true,
                    recordOutputs: true,
                }
            })

            await step.realtime.publish(`status-success-${nodeId}`, channel.status, {
                nodeId,
                status: "success",
            });

            return {
                ...context,
                [data.variableName]: text
            }

        } catch (err) {
            throw err;
        }
    } catch (err) {
        // ── ERROR ──────────────────────────────────────────────
        const message = err instanceof Error ? err.message : "Unknown error";

        // Critical: non-durable so it always fires on failure
        await inngest.realtime.publish(channel.status, {
            nodeId,
            status: "error",
            error: message,
        });

        throw new NonRetriableError(message || "something went wrong"); // rethrow so Inngest still marks the step/run as failed
    }
}
