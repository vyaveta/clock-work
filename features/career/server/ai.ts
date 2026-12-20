import "server-only";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { generateText, Output, type LanguageModel } from "ai";
import type z from "zod";
import { parseAiChoice } from "@/features/campaigns/ai-choice";
import { getCredentialValue } from "@/features/credentials/server/get-credential-value";

/** A problem to tell the person in plain words, with the HTTP status to answer with. */
export class CareerError extends Error {
    constructor(message: string, readonly status = 400) {
        super(message);
        this.name = "CareerError";
    }
}

/** Longer than this and a serverless function would be cut off anyway (the routes allow 60 seconds). */
const AI_TIMEOUT_MS = 55_000;

/**
 * The AI the person chose: the provider and model, and one of their own saved keys, else the app's key. A key must be
 * the person's own and for this provider, so it can never be someone else's.
 */
export async function careerModel(userId: string, wanted: { provider?: unknown; model?: unknown; credentialId?: unknown }) {
    const choice = parseAiChoice(wanted);
    if (!choice) throw new CareerError("Choose the AI first.");
    // A key that is not text is the same as none: the app's own key.
    const chosen = typeof wanted.credentialId === "string" ? wanted.credentialId : "";
    const apiKey = chosen
        ? await getCredentialValue(chosen, userId, choice.provider === "gemini" ? "GEMINI" : "GROQ")
        : choice.provider === "gemini" ? process.env.GOOGLE_GENERATIVE_AI_API_KEY : process.env.GROQ_API_KEY;
    if (!apiKey) throw new CareerError(chosen ? "That AI credential was not found." : `No ${choice.provider === "gemini" ? "Gemini" : "Groq"} key is configured. Choose one of your saved keys.`);
    return (choice.provider === "gemini" ? createGoogleGenerativeAI({ apiKey })(choice.model) : createGroq({ apiKey })(choice.model)) as unknown as LanguageModel;
}

type Failure = { name?: string; statusCode?: number; message?: string };

/** What went wrong, in words a person can act on. The AI SDK wraps an error it retried in one that holds the last. */
function explain(error: unknown) {
    const cause = ((error as { lastError?: unknown } | null)?.lastError ?? error) as Failure | null;
    const status = typeof cause?.statusCode === "number" ? cause.statusCode : 0;
    const text = String(cause?.message ?? "").toLowerCase();
    if (cause?.name === "TimeoutError" || cause?.name === "AbortError") return new CareerError("The AI did not answer in time. Try again, or choose a faster model.", 504);
    if (cause?.name === "AI_NoObjectGeneratedError") return new CareerError("The AI's answer could not be read. Try again, or choose another model.", 502);
    if (status === 401 || status === 403 || /api key|api_key|unauthorized|permission/.test(text)) return new CareerError("The AI refused the key. Check the saved credential, or choose another key.", 400);
    if (status === 404) return new CareerError("That model is not available for this key. Choose another model.", 400);
    if (status === 413) return new CareerError("There is too much text for this model's limit. Choose another model.", 400);
    if (status === 429) return new CareerError("The AI is busy or out of free quota. Wait a minute, or choose another model or key.", 429);
    if (status === 400) return new CareerError("This model could not answer in the form needed. Choose another model.", 400);
    return new CareerError("The AI could not answer right now. Try again, or choose another model.", 502);
}

/**
 * One AI call that must return an object of the given shape. A failed call is never logged with its text: an AI error
 * can hold the whole request, and the request holds a person's resume and details.
 */
export async function askForObject<S extends z.ZodType>(model: LanguageModel, call: { system: string; prompt: string; schema: S; maxOutputTokens: number }) {
    try {
        const { output } = await generateText({
            model,
            system: call.system,
            prompt: call.prompt,
            output: Output.object({ schema: call.schema }),
            maxOutputTokens: call.maxOutputTokens,
            maxRetries: 1,
            abortSignal: AbortSignal.timeout(AI_TIMEOUT_MS),
        });
        return output as z.infer<S>;
    } catch (error) {
        const cause = ((error as { lastError?: unknown } | null)?.lastError ?? error) as Failure | null;
        console.error("A career AI call failed", { name: cause?.name, status: cause?.statusCode });
        throw explain(error);
    }
}
