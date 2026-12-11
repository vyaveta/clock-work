import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import type { generateText } from "ai";
import Handlebars from "handlebars";
import { NonRetriableError } from "inngest";
import { getCredential } from "@/features/credentials/server/get-credential-value";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { runModel } from "@/features/executions/lib/run-model";
import type { NodeExecutor } from "@/features/executions/types";
import prisma from "@/lib/db";
import { ANTHROPIC, CLOUDFLARE, NVIDIA, OPENAI, OPENROUTER, type AiProvider } from "./providers";

Handlebars.registerHelper("json", (value: unknown) => new Handlebars.SafeString(JSON.stringify(value, null, 2)));

type AiPromptData = {
    credentialId?: string;
    variableName?: string;
    model?: string;
    systemPrompt?: string;
    userPrompt?: string;
};

/**
 * The AI SDK reads errors as {error:{message}}. Cloudflare sends {errors:[{message}]}, and NVIDIA
 * sends {detail} or a line of plain text.
 */
const readableErrors: typeof fetch = async (input, init) => {
    const response = await fetch(input, init);
    if (response.ok) return response;
    const body = (await response.text()).trim();
    let message = "";
    try {
        const parsed = JSON.parse(body);
        const detail = Array.isArray(parsed?.detail) ? parsed.detail[0]?.msg : parsed?.detail;
        message = parsed?.error?.message ?? parsed?.errors?.[0]?.message ?? detail ?? parsed?.message ?? parsed?.title ?? "";
    } catch {
        // Not JSON. A short line of text is the reason; a web page is not.
        if (body.length <= 200 && !body.startsWith("<")) message = body;
    }
    return Response.json(
        { error: { message: message || `The request failed (${response.status}).` } },
        { status: response.status, headers: response.headers.has("retry-after") ? { "retry-after": response.headers.get("retry-after")! } : {} },
    );
};

/** Claude models that can hand a declined request to another Claude model by themselves. */
const CLAUDE_WITH_FALLBACKS = /^claude-(opus-5(-5)?|sonnet-5-5|fable-5-[12])(-\d{8})?$/;

/** The model to call, with any setting only its service has. */
function modelCall(provider: AiProvider, baseURL: string, apiKey: string, model: string): Pick<Parameters<typeof generateText>[0], "model" | "providerOptions"> {
    if (provider.id === "anthropic") {
        return {
            model: createAnthropic({ baseURL, apiKey })(model),
            ...(CLAUDE_WITH_FALLBACKS.test(model) ? { providerOptions: { anthropic: { fallbacks: "default" } } } : {}),
        };
    }
    // OpenAI's Responses API, asking OpenAI not to keep the prompt and answer.
    if (provider.id === "openai") return { model: createOpenAI({ baseURL, apiKey })(model), providerOptions: { openai: { store: false } } };
    // The rest speak OpenAI's older chat format.
    return { model: createOpenAI({ name: provider.id, baseURL, apiKey, fetch: readableErrors }).chat(model) };
}

const aiPromptExecutor = (provider: AiProvider): NodeExecutor<AiPromptData> => async ({ data, nodeId, context, step, workflowId, report }) =>
    withNodeStatus(step, nodeId, `${provider.label} failed`, async () => {
        const fail = (message: string): never => { throw new NonRetriableError(message); };

        const variableName = data.variableName || fail(`Set a variable name in the ${provider.label} step.`);
        const template = data.userPrompt || fail(`Write a prompt in the ${provider.label} step.`);
        const credentialId = data.credentialId || fail(`Choose a credential in the ${provider.label} step's settings and save the workflow.`);
        const model = data.model?.trim() || fail(`Choose a model in the ${provider.label} step's settings before running this workflow.`);
        if (provider.isFreeModel && !provider.isFreeModel(model)) fail(`"${model}" is not a free ${provider.label} model. Choose another in the node settings.`);

        // Plain text for a model, so values go in as they are, not as HTML codes.
        const render = (text: string) => Handlebars.compile(text, { noEscape: true })(context);
        const system = data.systemPrompt ? render(data.systemPrompt) : "You are a helpful assistant.";
        const prompt = render(template);

        // Looked up outside step.run so the decrypted key is never stored in Inngest state.
        const { userId } = await prisma.workFlow.findUniqueOrThrow({ where: { id: workflowId }, select: { userId: true } });
        const credential = await getCredential(credentialId, userId, provider.credentialType)
            ?? fail(`The ${provider.label} credential for this node no longer exists. Choose another one.`);

        let baseURL = provider.baseURL;
        if (baseURL.includes("{accountId}")) {
            const accountId = credential.details.accountId ?? fail(`The ${provider.label} credential has no account ID. Open it and add one.`);
            baseURL = baseURL.replace("{accountId}", encodeURIComponent(accountId));
        }

        report?.({ input: { model, systemPrompt: system, prompt } });

        const text = await runModel(step, `${provider.id}-${nodeId}`, {
            ...modelCall(provider, baseURL, credential.value, model),
            system,
            prompt,
            ...(provider.maxOutputTokens ? { maxOutputTokens: provider.maxOutputTokens } : {}),
        }, { timeoutMs: provider.timeoutMs, rejectDeclined: true });
        if (!text.trim()) fail("The model returned no text. Try again, or choose another model.");

        return { ...context, [variableName]: text };
    });

export const openRouterExecutor = aiPromptExecutor(OPENROUTER);
export const cloudflareExecutor = aiPromptExecutor(CLOUDFLARE);
export const nvidiaExecutor = aiPromptExecutor(NVIDIA);
export const openAiExecutor = aiPromptExecutor(OPENAI);
export const anthropicExecutor = aiPromptExecutor(ANTHROPIC);
