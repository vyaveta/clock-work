import "server-only";
import { SINGLE_VARIABLE, lookup } from "@/features/executions/components/if-else/evaluate";
import type { WorkflowContext } from "@/features/executions/types";
import { HAS_VARIABLE } from "../for-each/config";
import { render } from "../modify/apply";
import { MAX_INPUT_CHARS, readInputJson } from "./config";

/**
 * The few Apify API calls the Apify step makes. The token is only ever sent in the Authorization header,
 * never in an address, and nothing here keeps it. Written up in documentation/ASSETS_AND_APIFY_NODES.md.
 */

const API = "https://api.apify.com/v2";

/** What kind of trouble Apify reported, so the step can decide whether to try again. */
export type ApifyFailure = "auth" | "missing" | "input" | "money" | "denied" | "busy" | "unreachable" | "other";

export class ApifyError extends Error {
    constructor(message: string, readonly kind: ApifyFailure, readonly status?: number) {
        super(message);
        this.name = "ApifyError";
    }
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** Ids in an address: Apify's are letters and numbers. Anything else could change which address is called. */
const SAFE_ID = /^[A-Za-z0-9_~.-]{3,100}$/;
const safeId = (id: string, what: string) => {
    if (!SAFE_ID.test(id)) throw new ApifyError(`${what} has an ID that can't be used.`, "other");
    return encodeURIComponent(id);
};

type Fetcher = typeof fetch;

type Request = {
    method?: "GET" | "POST";
    query?: Record<string, string | number | undefined>;
    body?: unknown;
    timeoutMs: number;
};

async function call(token: string, path: string, request: Request, fetcher: Fetcher): Promise<Response> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(request.query ?? {})) if (value !== undefined && value !== "") query.set(key, String(value));
    const url = `${API}/${path}${query.size ? `?${query}` : ""}`;
    try {
        return await fetcher(url, {
            method: request.method ?? "GET",
            headers: {
                Authorization: `Bearer ${token}`,
                Accept: "application/json",
                ...(request.body !== undefined ? { "Content-Type": "application/json" } : {}),
            },
            body: request.body !== undefined ? JSON.stringify(request.body) : undefined,
            signal: AbortSignal.timeout(request.timeoutMs),
            cache: "no-store",
        });
    } catch (error) {
        const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
        throw new ApifyError(`Apify could not be reached${timedOut ? ` (no answer within ${Math.round(request.timeoutMs / 1000)} seconds)` : ""}.`, "unreachable");
    }
}

/** What Apify said was wrong: `{ "error": { "type", "message" } }`. */
function errorDetail(body: string) {
    try {
        const message = (JSON.parse(body) as { error?: { message?: unknown } })?.error?.message;
        return typeof message === "string" ? clip(message.replace(/\s+/g, " ").trim(), 300) : "";
    } catch {
        return "";
    }
}

async function fail(response: Response, what: string): Promise<never> {
    const detail = errorDetail((await response.text().catch(() => "")).slice(0, 4000));
    const status = response.status;
    if (status === 401) throw new ApifyError("Apify did not accept the API token. Save a new one under Credentials and choose it in this step.", "auth", status);
    if (status === 402) throw new ApifyError(`Apify says your account cannot pay for this${detail ? `: ${detail}` : "."} Check your usage and plan in the Apify Console.`, "money", status);
    if (status === 403) throw new ApifyError(`Apify did not allow this${detail ? `: ${detail}` : "."}`, "denied", status);
    if (status === 404) throw new ApifyError(`${what} was not found on Apify${detail ? ` (${detail})` : ""}.`, "missing", status);
    if (status === 400) throw new ApifyError(`Apify rejected the input${detail ? `: ${detail}` : "."}`, "input", status);
    if (status === 429) throw new ApifyError("Apify says to slow down: too many requests.", "busy", status);
    if (status >= 500) throw new ApifyError(`Apify had a problem on its side (${status}).`, "unreachable", status);
    throw new ApifyError(`Apify answered ${status}${detail ? `: ${detail}` : "."}`, "other", status);
}

async function readData(response: Response): Promise<Record<string, unknown>> {
    const body = await response.json().catch(() => null) as { data?: unknown } | null;
    if (!body || typeof body.data !== "object" || body.data === null) throw new ApifyError("Apify's answer could not be read.", "other", response.status);
    return body.data as Record<string, unknown>;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

/* ---------- Runs ---------- */

export type StartedRun = { id: string; datasetId: string; status: string };

/** Starts an Actor and returns at once, without waiting for it to finish. */
export async function startRun(
    token: string,
    actor: { id: string; label: string },
    input: Record<string, unknown>,
    options: { timeoutSeconds: number; maxItems: number; maxCostUsd?: number },
    fetcher: Fetcher = fetch,
): Promise<StartedRun> {
    const response = await call(token, `actors/${safeId(actor.id, "The Actor")}/runs`, {
        method: "POST",
        query: { timeout: options.timeoutSeconds, maxItems: options.maxItems, maxTotalChargeUsd: options.maxCostUsd },
        body: input,
        timeoutMs: 30_000,
    }, fetcher);
    if (!response.ok) await fail(response, `The Actor "${actor.label}"`);
    const run = await readData(response);
    const id = text(run.id);
    const datasetId = text(run.defaultDatasetId);
    if (!id || !datasetId) throw new ApifyError("Apify started the run but did not say where its results go.", "other", response.status);
    return { id, datasetId, status: text(run.status) || "READY" };
}

export type RunInfo = {
    status: string;
    statusMessage: string;
    consoleUrl: string;
    usageUsd: number | null;
};

/** The run's state. Apify holds the request open up to `waitSeconds` (at most 60) for the run to finish. */
export async function getRun(token: string, runId: string, waitSeconds: number, fetcher: Fetcher = fetch): Promise<RunInfo> {
    const response = await call(token, `actor-runs/${safeId(runId, "The run")}`, {
        query: { waitForFinish: Math.min(60, Math.max(0, Math.round(waitSeconds))) },
        timeoutMs: Math.round(waitSeconds) * 1000 + 15_000,
    }, fetcher);
    if (!response.ok) await fail(response, "The run");
    const run = await readData(response);
    const cost = typeof run.usageTotalUsd === "number" ? run.usageTotalUsd : typeof run.usageUsd === "number" ? run.usageUsd : null;
    return {
        status: text(run.status) || "UNKNOWN",
        statusMessage: clip(text(run.statusMessage), 300),
        // Only a link on Apify's own site is passed on; without one, the run's page is built from its ID.
        consoleUrl: /^https:\/\/console\.apify\.com\//.test(text(run.consoleUrl)) ? text(run.consoleUrl) : runLink(runId),
        usageUsd: cost !== null && Number.isFinite(cost) ? Math.round(cost * 10_000) / 10_000 : null,
    };
}

/** Where a run can be looked at in the Apify Console. */
export const runLink = (runId: string) => `https://console.apify.com/view/runs/${encodeURIComponent(runId)}`;

/** Asks Apify to stop a run. The caller does not depend on it working: the run's own timeout is the backstop. */
export async function abortRun(token: string, runId: string, fetcher: Fetcher = fetch): Promise<void> {
    const response = await call(token, `actor-runs/${safeId(runId, "The run")}/abort`, { method: "POST", timeoutMs: 15_000 }, fetcher);
    if (!response.ok) await fail(response, "The run");
}

/** Runs that have ended, one way or another. The others (READY, RUNNING, TIMING-OUT, ABORTING) are still going. */
export const FINISHED = new Set(["SUCCEEDED", "FAILED", "TIMED-OUT", "ABORTED"]);

/* ---------- Items ---------- */

/** A dataset that is bigger than this is not read: it would not fit in memory on a small server. */
const MAX_DOWNLOAD_BYTES = 40 * 1024 * 1024;

async function readCapped(response: Response, max: number): Promise<string> {
    const length = Number(response.headers.get("content-length"));
    if (Number.isFinite(length) && length > max) throw new ApifyError(`The items are over ${Math.round(max / 1048576)} MB. Lower "Most items" or keep fewer fields.`, "other");
    if (!response.body) return response.text();
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let received = 0;
    let out = "";
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > max) {
            await reader.cancel().catch(() => undefined);
            throw new ApifyError(`The items are over ${Math.round(max / 1048576)} MB. Lower "Most items" or keep fewer fields.`, "other");
        }
        out += decoder.decode(value, { stream: true });
    }
    return out + decoder.decode();
}

export type DatasetItems = { items: Record<string, unknown>[]; total: number };

/** The first `limit` items of a dataset, without the hidden (#-prefixed) fields and without empty items. */
export async function getItems(token: string, datasetId: string, options: { limit: number; fields?: string[] }, fetcher: Fetcher = fetch): Promise<DatasetItems> {
    const response = await call(token, `datasets/${safeId(datasetId, "The dataset")}/items`, {
        query: { format: "json", clean: "true", limit: options.limit, fields: options.fields?.length ? options.fields.join(",") : undefined },
        timeoutMs: 90_000,
    }, fetcher);
    if (!response.ok) await fail(response, "The dataset");
    let parsed: unknown;
    try {
        parsed = JSON.parse(await readCapped(response, MAX_DOWNLOAD_BYTES));
    } catch (error) {
        if (error instanceof ApifyError) throw error;
        throw new ApifyError("The items could not be read: Apify did not send valid JSON.", "other", response.status);
    }
    if (!Array.isArray(parsed)) throw new ApifyError("The items could not be read: Apify did not send a list.", "other", response.status);
    // An item is normally an object; anything else is kept under "value" so a list never holds a bare number.
    const items = parsed.map((item) => (item && typeof item === "object" && !Array.isArray(item) ? item as Record<string, unknown> : { value: item }));
    const total = Number(response.headers.get("x-apify-pagination-total"));
    return { items, total: Number.isFinite(total) && total >= items.length ? total : items.length };
}

/** Checks a token with Apify, so a mistyped one is caught when it is saved, not on the first run. Network trouble is "unknown". */
export async function checkToken(token: string, fetcher: Fetcher = fetch): Promise<{ ok: true } | { ok: false; message: string } | { ok: "unknown" }> {
    try {
        const response = await call(token, "users/me", { timeoutMs: 15_000 }, fetcher);
        if (response.ok) return { ok: true };
        if (response.status === 401) return { ok: false, message: "Apify did not accept this token. Copy it again from the Apify Console: it is shown only once, when it is created." };
        return { ok: "unknown" };
    } catch {
        return { ok: "unknown" };
    }
}

/* ---------- What goes into the workflow ---------- */

/** The list a workflow gets holds up to this many characters of JSON. A step's result is kept by the run, and the run's limit is a few MB. */
export const LIST_BUDGET_CHARS = 900_000;
const BIG_ITEM_CHARS = 200_000;
const LONG_TEXT_CHARS = 10_000;

/** An item that is very large has its long texts cut, so one huge page does not fill the whole list. */
function shrink(value: unknown, depth = 0): unknown {
    if (typeof value === "string") return value.length > LONG_TEXT_CHARS ? `${value.slice(0, LONG_TEXT_CHARS)}… [cut: ${value.length.toLocaleString()} characters in all]` : value;
    if (depth > 30) return null;
    if (Array.isArray(value)) return value.map((item) => shrink(item, depth + 1));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shrink(item, depth + 1)]));
    return value;
}

/** The items that fit the budget, in order, and whether some were left out. */
export function fitItems(items: Record<string, unknown>[], total: number, budget = LIST_BUDGET_CHARS) {
    const kept: Record<string, unknown>[] = [];
    let used = 2;
    for (const original of items) {
        let item = original;
        let size = JSON.stringify(item)?.length ?? 0;
        if (size > BIG_ITEM_CHARS) {
            item = shrink(item) as Record<string, unknown>;
            size = JSON.stringify(item)?.length ?? 0;
        }
        if (used + size + 1 > budget) break;
        kept.push(item);
        used += size + 1;
    }
    return { items: kept, count: kept.length, total: Math.max(total, items.length), truncated: Math.max(total, items.length) > kept.length };
}

/* ---------- The Actor's input ---------- */

/**
 * The input as an object, with {{variables}} filled in. The JSON is read first and only the text values are filled in, so
 * what a variable holds can never change the structure. A text that is exactly one variable keeps the variable's own value
 * (a list stays a list, a number stays a number); any other text is filled in as text.
 */
export function renderInput(source: string, context: WorkflowContext): { ok: true; value: Record<string, unknown> } | { ok: false; message: string } {
    const parsed = readInputJson(source);
    if (!parsed.ok) return parsed;
    let problem = "";
    const fillIn = (value: unknown, depth: number): unknown => {
        if (depth > 40) {
            problem ||= "The input is nested too deeply.";
            return null;
        }
        if (typeof value === "string") {
            if (!HAS_VARIABLE.test(value)) return value;
            const single = SINGLE_VARIABLE.exec(value);
            if (single) return lookup(single[1], context) ?? "";
            try {
                return render(value, context);
            } catch (error) {
                problem ||= `"${clip(value, 80)}" in the input can't be read. ${error instanceof Error ? error.message.split("\n")[0] : ""}`.trim();
                return value;
            }
        }
        if (Array.isArray(value)) return value.map((item) => fillIn(item, depth + 1));
        if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fillIn(item, depth + 1)]));
        return value;
    };
    const filled = fillIn(parsed.value, 0) as Record<string, unknown>;
    if (problem) return { ok: false, message: problem };
    if ((JSON.stringify(filled)?.length ?? 0) > MAX_INPUT_CHARS) return { ok: false, message: `The input is over ${MAX_INPUT_CHARS.toLocaleString()} characters once its variables are filled in. Send the Actor less.` };
    return { ok: true, value: filled };
}
