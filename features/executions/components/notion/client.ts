import "server-only"
import { createHash } from "node:crypto"
import { clip } from "@/features/chat/failure"

/**
 * A small client for Notion's public API, on the person's own integration token.
 *
 * - Notion allows an integration about three requests a second (180 a minute on most plans), so requests with
 *   the same token are spaced out. When Notion says to slow down, its Retry-After is waited for here if it is
 *   short, and handed to the caller if it is long.
 * - A change is sent once. It is sent again only when Notion said it was not carried out (too many requests,
 *   overloaded, a conflict). When the answer is lost, or Notion fails while answering, it may have been saved.
 * See documentation/NOTION_NODE.md.
 */

/** The version of Notion's API this client is written for. */
export const NOTION_VERSION = "2026-12-01"
const API = "https://api.notion.com"
const TIMEOUT_MS = 30_000
export const MIN_GAP_MS = 350
const MAX_ATTEMPTS = 3
/** The longest one request waits here for Notion. A longer wait is left to Inngest, which holds no server open. */
const MAX_WAIT_MS = 20_000
/** Notion refuses a larger request. */
const MAX_BODY_BYTES = 500 * 1000

export type NotionErrorKind =
    | "auth" | "forbidden" | "block_limit" | "not_found" | "invalid" | "too_large"
    | "rate_limited" | "busy" | "conflict" | "server" | "network"

export class NotionError extends Error {
    /** How long Notion asked to wait, when it said. */
    readonly retryAfterMs?: number
    /** A change whose outcome is unknown: it must not be sent again. */
    readonly maybeApplied: boolean

    constructor(message: string, readonly kind: NotionErrorKind, info: { retryAfterMs?: number; maybeApplied?: boolean; cause?: unknown } = {}) {
        super(message, { cause: info.cause })
        this.name = "NotionError"
        this.retryAfterMs = info.retryAfterMs
        this.maybeApplied = info.maybeApplied === true
    }
}

export type NotionRequest = {
    method: "GET" | "POST" | "PATCH"
    path: string
    query?: [string, string][]
    body?: Record<string, unknown>
    /** Changes something in Notion. */
    write?: boolean
    /** What a "not found" answer is about, for the message. */
    about?: "page" | "database"
}

export type NotionClient = (request: NotionRequest) => Promise<Record<string, unknown>>

/** Replaced in tests, so nothing goes over the network and no real time passes. */
export type NotionClientOptions = {
    fetch?: typeof fetch
    sleep?: (ms: number) => Promise<unknown>
    now?: () => number
}

/** When the next request of each token may go. Shared by everything this server process runs. */
const turns = new Map<string, number>()

const SLOW_DOWN = "Notion is limiting this integration's requests. Try again in a little while."

/** What an answer that is not a success means, in words for the person who built the workflow. */
async function readFailure(response: Response, request: NotionRequest): Promise<NotionError> {
    const body = await response.json().catch(() => ({})) as { message?: unknown; additional_data?: Record<string, unknown> } | null
    const extra = body?.additional_data ?? {}
    const said = typeof body?.message === "string" && body.message ? ` Notion said: ${clip(body.message, 300)}` : ""
    const seconds = Number(response.headers.get("retry-after") ?? extra.retry_after)
    const retryAfterMs = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined
    const status = response.status

    if (status === 401) return new NotionError("Notion does not accept the integration token. Check it under Credentials, or save a new one.", "auth")
    if (status === 403 && extra.block_limit) {
        return new NotionError("The Notion workspace has used all the blocks its plan allows, so nothing new can be added. Delete something or upgrade the workspace in Notion.", "block_limit")
    }
    if (status === 403) {
        return new NotionError(`The integration is not allowed to do this. In Notion's developer portal, open it and turn on the capability this step needs (read, insert or update content).${said}`, "forbidden")
    }
    if (status === 404) {
        const what = request.about ?? "page or database"
        return new NotionError(`Notion could not find that ${what}, or the integration has not been given access to it. Open it in Notion, choose ••• (top right) → Connections, add your integration, and check the link.${said}`, "not_found")
    }
    if (status === 429) {
        if (extra.rate_limit_reason === "public_api_request_blocked") return new NotionError(`Notion is blocking this integration's requests.${said}`, "forbidden")
        return new NotionError(SLOW_DOWN, "rate_limited", { retryAfterMs })
    }
    if (status === 529) return new NotionError("Notion is overloaded. Try again later.", "busy", { retryAfterMs })
    if (status === 409) return new NotionError("Notion was changing the same thing at that moment. Try again.", "conflict")
    if (status >= 500) {
        return request.write
            ? new NotionError(`Notion had a problem (${status}), so this may or may not have been done. Check Notion before running the step again.`, "server", { maybeApplied: true })
            : new NotionError(`Notion had a problem (${status}). Try again later.`, "server")
    }
    return new NotionError(said ? `Notion did not accept it.${said}` : `Notion answered with error ${status}.`, "invalid")
}

export function createNotionClient(token: string, options: NotionClientOptions = {}): NotionClient {
    const send = options.fetch ?? fetch
    const sleep = options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)))
    const now = options.now ?? Date.now
    const key = createHash("sha256").update(token).digest("hex")

    const takeTurn = async () => {
        const time = now()
        const at = Math.max(time, turns.get(key) ?? 0)
        if (at - time > MAX_WAIT_MS) throw new NotionError(SLOW_DOWN, "rate_limited", { retryAfterMs: at - time })
        turns.set(key, at + MIN_GAP_MS)
        if (at > time) await sleep(at - time)
    }
    const holdBack = (ms: number) => turns.set(key, Math.max(turns.get(key) ?? 0, now() + ms))

    return async (request) => {
        const query = request.query?.length ? `?${new URLSearchParams(request.query)}` : ""
        const body = request.body ? JSON.stringify(request.body) : undefined
        if (body && Buffer.byteLength(body) > MAX_BODY_BYTES) {
            throw new NotionError("That is more than Notion accepts in one request (500 KB). Use less text.", "too_large")
        }
        let waited = 0
        for (let attempt = 1; ; attempt++) {
            await takeTurn()
            let response: Response
            try {
                response = await send(`${API}${request.path}${query}`, {
                    method: request.method,
                    headers: {
                        Authorization: `Bearer ${token}`,
                        "Notion-Version": NOTION_VERSION,
                        "User-Agent": "clock-work",
                        ...(body ? { "Content-Type": "application/json" } : {}),
                    },
                    body,
                    signal: AbortSignal.timeout(TIMEOUT_MS),
                })
            } catch (error) {
                if (request.write) {
                    throw new NotionError("Notion did not answer, so this may or may not have been done. Check Notion before running the step again.", "network", { maybeApplied: true, cause: error })
                }
                if (attempt < 2) continue
                throw new NotionError("Could not reach Notion.", "network", { cause: error })
            }
            if (response.ok) {
                try {
                    return await response.json() as Record<string, unknown>
                } catch (error) {
                    if (request.write) {
                        throw new NotionError("Notion took the change, but its answer could not be read. Check Notion before running the step again.", "server", { maybeApplied: true, cause: error })
                    }
                    throw new NotionError("Notion's answer could not be read.", "server", { cause: error })
                }
            }

            const failure = await readFailure(response, request)
            // These say the request was not carried out, so even a change can be sent again. A server error does not.
            const again = failure.kind === "rate_limited" || failure.kind === "busy" || failure.kind === "conflict" || (failure.kind === "server" && !request.write)
            const wait = failure.retryAfterMs ?? 1000 * 2 ** (attempt - 1)
            if (again && attempt < MAX_ATTEMPTS && waited + wait <= MAX_WAIT_MS) {
                waited += wait
                holdBack(wait)
                continue
            }
            if (failure.retryAfterMs) holdBack(failure.retryAfterMs)
            throw failure
        }
    }
}

export type NotionTokenCheck =
    | { ok: true; workspace: string }
    /** `definitive`: Notion itself said no. Otherwise it could not be reached, which proves nothing. */
    | { ok: false; message: string; definitive: boolean }

/** Asks Notion whose token this is, when a credential is saved. */
export async function checkNotionToken(token: string, options: NotionClientOptions = {}): Promise<NotionTokenCheck> {
    try {
        const me = await createNotionClient(token, options)({ method: "GET", path: "/v1/users/me" })
        const workspace = (me.bot as { workspace_name?: unknown } | undefined)?.workspace_name
        return { ok: true, workspace: typeof workspace === "string" ? workspace : "" }
    } catch (error) {
        if (error instanceof NotionError && error.kind === "auth") {
            return { ok: false, message: "Notion does not accept this token. Check that you copied all of it, from the integration's Configuration tab.", definitive: true }
        }
        return { ok: false, message: "Could not check the token with Notion just now.", definitive: false }
    }
}
