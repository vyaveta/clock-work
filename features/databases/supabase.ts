/**
 * What is known about a Supabase project without asking it: its address and what kind of key was pasted.
 * Shared by the credential form (in the browser), the credentials router and the Supabase step (on the server).
 * Written up in documentation/SUPABASE_AND_REDIS_NODES.md.
 */

/** A hosted project lives at https://<project ref>.supabase.co. Nothing else is ever called, so a step cannot be pointed at a private network. */
export const SUPABASE_HOST_SUFFIXES = [".supabase.co", ".supabase.in"] as const;

/** A project ref is a short run of lower-case letters and numbers (20 for every project made so far). */
const PROJECT_REF = /^[a-z0-9][a-z0-9-]{4,60}[a-z0-9]$/;

export const PROJECT_URL_EXAMPLE = "https://abcdefghijklmnopqrst.supabase.co";

export type ProjectUrl = { ok: true; url: string; ref: string } | { ok: false; message: string };

const NOT_A_PROJECT = `That is not a Supabase project URL. It looks like ${PROJECT_URL_EXAMPLE} and is shown on your project's Settings > API page.`;

/**
 * The project's address from whatever was pasted: the URL itself (with or without https://, with a path after it),
 * or the dashboard link of the project (https://supabase.com/dashboard/project/<ref>). Returns the clean address.
 */
export function parseProjectUrl(text: string): ProjectUrl {
    const raw = text.trim();
    if (!raw) return { ok: false, message: `Paste the project URL, like ${PROJECT_URL_EXAMPLE}` };
    if (/\s/.test(raw)) return { ok: false, message: "Remove the spaces: paste just the project URL." };

    let url: URL;
    try {
        url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    } catch {
        return { ok: false, message: NOT_A_PROJECT };
    }
    if (url.protocol !== "https:") return { ok: false, message: `The project URL starts with https://, like ${PROJECT_URL_EXAMPLE}` };
    if (url.username || url.password) return { ok: false, message: "Leave out anything before the @: the project URL has no user name or password in it." };
    if (url.port && url.port !== "443") return { ok: false, message: NOT_A_PROJECT };

    const host = url.hostname.toLowerCase().replace(/\.$/, "");

    // The dashboard's own address carries the ref, so a link copied from the browser works too.
    if (host === "supabase.com" || host === "app.supabase.com") {
        const ref = /^\/dashboard\/project\/([a-z0-9-]+)/.exec(url.pathname)?.[1];
        if (ref && PROJECT_REF.test(ref)) return { ok: true, url: `https://${ref}.supabase.co`, ref };
        return { ok: false, message: NOT_A_PROJECT };
    }

    const suffix = SUPABASE_HOST_SUFFIXES.find((end) => host.endsWith(end));
    const ref = suffix ? host.slice(0, -suffix.length) : "";
    if (!suffix || !PROJECT_REF.test(ref)) return { ok: false, message: NOT_A_PROJECT };
    return { ok: true, url: `https://${host}`, ref };
}

/* Keys. Supabase has two families: the new ones (sb_publishable_…, sb_secret_…) and the older JWT keys (anon, service_role). */

export type SupabaseKeyRole = "service_role" | "anon" | "secret" | "publishable" | "unknown";

/** A key shaped like the older JWT keys: three dot-separated parts that start with eyJ. */
export const isJwtKey = (key: string) => /^eyJ[\w-]*\.[\w-]+\.[\w-]*$/.test(key);

/** What a pasted key is: the new kinds say so in their prefix, the older ones in the "role" inside them. */
export function supabaseKeyRole(key: string): SupabaseKeyRole {
    if (key.startsWith("sb_secret_")) return "secret";
    if (key.startsWith("sb_publishable_")) return "publishable";
    if (!isJwtKey(key)) return "unknown";
    try {
        const body = key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
        const payload = JSON.parse(atob(body + "=".repeat((4 - (body.length % 4)) % 4))) as { role?: unknown };
        return payload.role === "service_role" ? "service_role" : payload.role === "anon" ? "anon" : "unknown";
    } catch {
        return "unknown";
    }
}

/** True for the keys that skip row-level security. */
export const hasFullAccess = (role: SupabaseKeyRole) => role === "service_role" || role === "secret";

export const KEY_ROLE_LABELS: Record<SupabaseKeyRole, string> = {
    service_role: "service role key",
    secret: "secret key",
    anon: "anon key",
    publishable: "publishable key",
    unknown: "API key",
};

/** The two kinds of key that look right. A key that fails this only gets a warning: Supabase may change its formats. */
export const SUPABASE_KEY_PATTERN = /^(?:sb_(?:secret|publishable)_[\w-]{10,}|eyJ[\w-]*\.[\w-]+\.[\w-]*)$/;

/** Letters, numbers and symbols only: a key goes into a header, which can't hold anything else. */
export const KEY_CHARACTERS = /^[\x21-\x7e]{1,4000}$/;

/** One request to a project's REST API (PostgREST), as the step plans it. Built in features/executions/components/supabase/request.ts. */
export type SupabaseCall = {
    method: "GET" | "POST" | "PATCH" | "DELETE";
    /** /rest/v1/<table>, or /rest/v1/rpc/<function>. */
    path: string;
    /** In order, because the same column can be filtered twice (a range). */
    query: [name: string, value: string][];
    body?: unknown;
    /** The Postgres schema to use; empty for the default, public. */
    schema: string;
    /** Values for the Prefer header: return=representation, resolution=merge-duplicates... */
    prefer: string[];
};
