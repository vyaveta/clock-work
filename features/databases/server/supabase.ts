import "server-only";
import { KEY_CHARACTERS, isJwtKey, parseProjectUrl, supabaseKeyRole, type SupabaseCall, type SupabaseKeyRole } from "../supabase";

/**
 * The calls the Supabase step and the credential form make to a project's REST API. The key is only ever sent in
 * headers, never in an address, and nothing here keeps it. Only the hosted project addresses that parseProjectUrl
 * accepts are called, so a step cannot be pointed at a private network. Written up in
 * documentation/SUPABASE_AND_REDIS_NODES.md.
 */

/** What kind of trouble Supabase reported, so the step can tell the person (and decide whether to try again). */
export type SupabaseFailure = "auth" | "denied" | "missing" | "input" | "conflict" | "busy" | "unreachable" | "too-big" | "other";

export class SupabaseError extends Error {
    constructor(
        message: string,
        readonly kind: SupabaseFailure,
        readonly status?: number,
        /** The request may have been carried out even though no answer came back, so sending it again could do it twice. */
        readonly maybeApplied = false,
    ) {
        super(message);
        this.name = "SupabaseError";
    }
}

type Fetcher = typeof fetch;

/** How long one call waits for Supabase, and how much of an answer is read. */
export const ANSWER_WITHIN_MS = 30_000;
export const MAX_ANSWER_BYTES = 5 * 1024 * 1024;

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** The only paths a step may call: one table, or one function. */
const SAFE_PATH = /^\/rest\/v1\/(?:rpc\/)?[A-Za-z_][A-Za-z0-9_$]{0,62}$/;

function headersFor(key: string, call: Pick<SupabaseCall, "method" | "schema" | "prefer" | "body">) {
    const headers: Record<string, string> = { apikey: key, Accept: "application/json" };
    // The older keys are JWTs and go in both headers, as Supabase's own libraries send them. The newer sb_… keys are not JWTs: apikey only.
    if (isJwtKey(key)) headers.Authorization = `Bearer ${key}`;
    if (call.body !== undefined) headers["Content-Type"] = "application/json";
    if (call.schema) headers[call.method === "GET" ? "Accept-Profile" : "Content-Profile"] = call.schema;
    if (call.prefer.length) headers.Prefer = call.prefer.join(",");
    return headers;
}

/** The problems that mean the request was never sent: the host is not there, or refused the connection. */
const NEVER_SENT = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "UND_ERR_CONNECT_TIMEOUT", "CERT_HAS_EXPIRED", "DEPTH_ZERO_SELF_SIGNED_CERT", "ERR_TLS_CERT_ALTNAME_INVALID", "UNABLE_TO_VERIFY_LEAF_SIGNATURE"]);

function unreachable(error: unknown): SupabaseError {
    const name = error instanceof Error ? error.name : "";
    const code = String((error as { cause?: { code?: unknown } } | null)?.cause?.code ?? "");
    if (name === "TimeoutError" || name === "AbortError") {
        return new SupabaseError(`Supabase did not answer within ${ANSWER_WITHIN_MS / 1000} seconds.`, "unreachable", undefined, true);
    }
    if (code === "ENOTFOUND") return new SupabaseError("No Supabase project answers at the saved project URL. Check it under Credentials.", "unreachable");
    return new SupabaseError("Supabase could not be reached.", "unreachable", undefined, !NEVER_SENT.has(code));
}

type Problem = { code?: string; message: string; details?: string; hint?: string };

/** What PostgREST said was wrong: { code, message, details, hint }. */
function readProblem(text: string): Problem {
    try {
        const body = JSON.parse(text) as Record<string, unknown> | null;
        if (body && typeof body === "object") {
            const field = (name: string) => (typeof body[name] === "string" ? clip((body[name] as string).replace(/\s+/g, " ").trim(), 300) : undefined);
            // The gateway answers { message }, PostgREST { code, message, details, hint }, and Auth { msg }.
            const message = field("message") ?? field("msg") ?? field("error_description") ?? field("error");
            if (message) return { code: field("code"), message, details: field("details"), hint: field("hint") };
        }
    } catch {
        // Not JSON: the plain text below.
    }
    return { message: clip(text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(), 200) };
}

const CONSTRAINTS: Record<string, string> = {
    "23505": "A row with the same value already exists (a unique rule on the table)",
    "23503": "A row it points to does not exist (a foreign key)",
    "23502": "A column that must have a value was left empty",
    "23514": "A value breaks a rule set on the table (a check)",
};

const suffix = (problem: Problem) => `${problem.details ? ` (${problem.details})` : ""}${problem.hint ? ` Hint: ${problem.hint}` : ""}`;

/** The error for an answer that was not a success. `name` is the table or function the call was for. */
function failure(status: number, text: string, name: string, isFunction: boolean): SupabaseError {
    const problem = readProblem(text);
    const code = problem.code ?? "";
    if (status === 401) {
        return new SupabaseError("Supabase did not accept the API key. Save a new one under Credentials and choose it in this step.", "auth", status);
    }
    if (status === 403 || code === "42501") {
        return new SupabaseError(
            `Supabase refused this: the key may not do it${name ? ` on "${name}"` : ""}. With row-level security on, use the service role (or secret) key, or add a policy that allows it. (${problem.message})`,
            "denied",
            status,
        );
    }
    if (status === 404 || code === "PGRST205" || code === "PGRST202" || code === "42P01" || code === "42883") {
        return new SupabaseError(
            isFunction
                ? `The function "${name}" was not found. Check its name and the schema, and that it is exposed under Settings > API.${suffix({ ...problem, details: undefined })}`
                : `The table "${name}" was not found. Check its name and the schema, and that it is exposed under Settings > API.${suffix({ ...problem, details: undefined })}`,
            "missing",
            status,
        );
    }
    if (status === 409 || code.startsWith("23")) {
        const said = `${CONSTRAINTS[code] ?? problem.message}${problem.details ? `: ${problem.details}` : ""}`;
        return new SupabaseError(`${said.replace(/\.$/, "")}.${problem.hint ? ` Hint: ${problem.hint}` : ""}`, "conflict", status);
    }
    if (status === 429) return new SupabaseError("Supabase says to slow down: too many requests.", "busy", status);
    if (status >= 500) {
        return new SupabaseError(
            `Supabase had a problem on its side (${status}). If the project is paused (free projects pause after a week without use), restore it in the Supabase dashboard.`,
            "unreachable",
            status,
            // A gateway that gives up may have passed the request on; a database error rolled it back.
            status >= 502,
        );
    }
    if (status === 400 || status === 406 || status === 416 || status === 422) {
        return new SupabaseError(`Supabase rejected the request: ${problem.message}${suffix(problem)}`, "input", status);
    }
    return new SupabaseError(`Supabase answered ${status}${problem.message ? `: ${problem.message}` : ""}.`, "other", status);
}

/** The text of an answer, up to a size: a bigger one is dropped, not held in memory. */
async function readText(response: Response, maxBytes: number): Promise<string> {
    const tooBig = () => new SupabaseError(`The answer is larger than ${Math.round(maxBytes / 1024 / 1024)} MB. Ask for fewer rows or columns (a lower limit, or only the columns you need).`, "too-big", response.status);
    if (Number(response.headers.get("content-length")) > maxBytes) {
        await response.body?.cancel().catch(() => undefined);
        throw tooBig();
    }
    if (!response.body) return "";
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > maxBytes) {
                await reader.cancel().catch(() => undefined);
                throw tooBig();
            }
            chunks.push(value);
        }
    } catch (error) {
        if (error instanceof SupabaseError) throw error;
        throw unreachable(error);
    }
    return new TextDecoder().decode(Buffer.concat(chunks, size));
}

export type SupabaseAnswer = { status: number; data: unknown };

/** Sends one planned request to the project and returns what it answered. Throws SupabaseError. */
export async function sendSupabase(
    connection: { projectUrl: string; key: string },
    call: SupabaseCall,
    options: { fetcher?: Fetcher; timeoutMs?: number; maxBytes?: number } = {},
): Promise<SupabaseAnswer> {
    const project = parseProjectUrl(connection.projectUrl);
    if (!project.ok) throw new SupabaseError("The saved project URL is not a Supabase project address. Save it again under Credentials.", "input");
    if (!KEY_CHARACTERS.test(connection.key)) throw new SupabaseError("The saved API key can't be used. Save it again under Credentials.", "auth");
    if (!SAFE_PATH.test(call.path)) throw new SupabaseError("The table or function name can't be used.", "input");

    const query = call.query.map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`).join("&");
    const name = call.path.split("/").pop() ?? "";
    const isFunction = call.path.startsWith("/rest/v1/rpc/");
    const timeoutMs = options.timeoutMs ?? ANSWER_WITHIN_MS;

    let response: Response;
    try {
        response = await (options.fetcher ?? fetch)(`${project.url}${call.path}${query ? `?${query}` : ""}`, {
            method: call.method,
            headers: headersFor(connection.key, call),
            body: call.body !== undefined ? JSON.stringify(call.body) : undefined,
            redirect: "manual",
            signal: AbortSignal.timeout(timeoutMs),
            cache: "no-store",
        });
    } catch (error) {
        throw unreachable(error);
    }

    const text = await readText(response, options.maxBytes ?? MAX_ANSWER_BYTES);
    if (response.status >= 300) {
        // A project never redirects its REST API; one that does is not the project the URL says it is.
        if (response.status < 400) throw new SupabaseError(`Supabase answered with a redirect (${response.status}), which is not followed.`, "other", response.status);
        throw failure(response.status, text, name, isFunction);
    }
    if (!text.trim()) return { status: response.status, data: null };
    try {
        return { status: response.status, data: JSON.parse(text) as unknown };
    } catch {
        throw new SupabaseError("Supabase's answer could not be read.", "other", response.status);
    }
}

export type SupabaseCheck =
    | { ok: true; role: SupabaseKeyRole }
    | { ok: false; /** True only when Supabase itself said the key or the address is wrong. */ definitive: boolean; field: "value" | "projectUrl"; message: string };

/**
 * Checks a project URL and key with the project, so a mistyped one is caught when it is saved and not on the first run.
 * Only an answer that says the key (or the address) is wrong is definitive; anything else (a project that is paused, a
 * slow answer, an endpoint that behaves differently) does not stop it being saved.
 */
export async function checkSupabase(projectUrl: string, key: string, fetcher: Fetcher = fetch): Promise<SupabaseCheck> {
    const project = parseProjectUrl(projectUrl);
    if (!project.ok) return { ok: false, definitive: true, field: "projectUrl", message: project.message };
    if (!KEY_CHARACTERS.test(key)) return { ok: false, definitive: true, field: "value", message: "The key has a character that can't be in a key. Copy it again from your project's API settings." };

    let response: Response;
    try {
        // The sign-in settings are public for any valid key, so this works for the anon and the service role key alike.
        response = await fetcher(`${project.url}/auth/v1/settings`, {
            headers: headersFor(key, { method: "GET", schema: "", prefer: [], body: undefined }),
            redirect: "manual",
            signal: AbortSignal.timeout(10_000),
            cache: "no-store",
        });
    } catch (error) {
        const code = String((error as { cause?: { code?: unknown } } | null)?.cause?.code ?? "");
        if (code === "ENOTFOUND") {
            return { ok: false, definitive: true, field: "projectUrl", message: "No Supabase project answers at that address. Check the project URL (Settings > API shows it)." };
        }
        return { ok: false, definitive: false, field: "value", message: "Supabase could not be reached to check it." };
    }

    if (response.ok) {
        await response.body?.cancel().catch(() => undefined);
        return { ok: true, role: supabaseKeyRole(key) };
    }
    const text = (await readText(response, 20_000).catch(() => "")) || "";
    const problem = readProblem(text);
    // Only the gateway's own words count: any other refusal might be about the endpoint, not the key.
    if ((response.status === 401 || response.status === 403) && /invalid (api key|jwt)|no api key/i.test(problem.message)) {
        return { ok: false, definitive: true, field: "value", message: "Supabase did not accept this API key for that project. Copy it again from your project's Settings > API Keys page." };
    }
    return { ok: false, definitive: false, field: "value", message: `Supabase answered ${response.status} when the key was checked.` };
}
