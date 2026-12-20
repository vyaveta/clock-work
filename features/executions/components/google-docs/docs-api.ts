import "server-only"
import { NonRetriableError } from "inngest"
import { MAX_READ_CHARS } from "./config"

const DOCS = "https://docs.googleapis.com/v1/documents"
const DRIVE = "https://www.googleapis.com/drive/v3/files"
const DOC_TYPE = "application/vnd.google-apps.document"

type GoogleError = { error?: { message?: string; status?: string; errors?: { reason?: string }[] } }

/** A message a person can act on, from Google's answer. */
export function docsErrorMessage(status: number, body: GoogleError) {
    const message = body.error?.message ?? ""
    const reason = body.error?.errors?.[0]?.reason ?? ""
    if (status === 401) return "Google access expired. Open the step and connect Google again."
    if (reason === "accessNotConfigured" || /has not been used in project|is disabled/i.test(message)) {
        return /drive/i.test(message)
            ? "The Google Drive API is turned off for this app. Turn it on in Google Cloud Console, under APIs & Services."
            : "The Google Docs API is turned off for this app. Turn it on in Google Cloud Console, under APIs & Services."
    }
    if (/insufficient (authentication scopes|permission)/i.test(message) || reason === "insufficientPermissions") {
        return "Google was not allowed to use your Docs. Open the step, connect Google again and tick the Drive box."
    }
    if (status === 403) return "This Google account is not allowed to change that document. Ask for edit access, or use a document you own."
    if (status === 404) return "Google could not find that document. Check the link, and that this Google account can open it."
    if (status === 400 && /not a Google Docs|not supported for this document|mime/i.test(message)) return "That file is not a Google Doc. Open it in Docs, or use File → Save as Google Docs first."
    return message ? `Google Docs: ${message}` : `Google Docs answered with error ${status}.`
}

/**
 * Calls Google. A busy answer (429, 5xx) means nothing was done, so Inngest asks again. When there is no answer
 * at all, a change may or may not have been made: it is never repeated, and the message says to look at the
 * document. Reads are simply tried again.
 */
async function call(token: string, url: string, init: RequestInit = {}, writes = true) {
    let response: Response
    try {
        response = await fetch(url, {
            ...init,
            headers: { Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
            signal: AbortSignal.timeout(30_000),
        })
    } catch (error) {
        if (writes) throw new NonRetriableError("Google did not answer, so this may or may not have been done. Check your Drive before running the step again.", { cause: error })
        throw new Error("Could not reach Google Docs.")
    }
    if (response.ok) return response.json().catch(() => ({})) as Promise<Record<string, unknown>>
    const body = await response.json().catch(() => ({})) as GoogleError
    const message = docsErrorMessage(response.status, body)
    if (response.status === 429 || response.status >= 500 || /rateLimitExceeded|userRateLimitExceeded/.test(body.error?.errors?.[0]?.reason ?? "")) throw new Error(message)
    throw new NonRetriableError(message)
}

const link = (id: string) => `https://docs.google.com/document/d/${id}/edit`

/** Sends edits to a document. Returns how many matches each replace changed. */
async function edit(token: string, id: string, requests: unknown[]) {
    const answer = await call(token, `${DOCS}/${encodeURIComponent(id)}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests }) })
    return (Array.isArray(answer.replies) ? answer.replies : []).map((reply) => Number(((reply as Record<string, { occurrencesChanged?: number }>).replaceAllText)?.occurrencesChanged ?? 0))
}

const replaceRequest = (pair: { find: string; replaceWith: string }) => ({ replaceAllText: { containsText: { text: pair.find, matchCase: true }, replaceText: pair.replaceWith } })

export type DocsRequest =
    | { operation: "create"; title: string; folder: string; content: string }
    | { operation: "template"; id: string; title: string; folder: string; pairs: { find: string; replaceWith: string }[] }
    | { operation: "append"; id: string; text: string }
    | { operation: "replace"; id: string; pairs: { find: string; replaceWith: string }[] }
    | { operation: "read"; id: string }

export async function runDocsOperation(token: string, request: DocsRequest): Promise<Record<string, unknown>> {
    switch (request.operation) {
        case "create": {
            // Drive makes the document inside the chosen folder in one call.
            const made = await call(token, `${DRIVE}?supportsAllDrives=true&fields=id,name`, {
                method: "POST",
                body: JSON.stringify({ name: request.title, mimeType: DOC_TYPE, ...(request.folder && request.folder !== "root" ? { parents: [request.folder] } : {}) }),
            })
            const id = String(made.id ?? "")
            if (!id) throw new NonRetriableError("Google did not say which document it made. Check your Drive.")
            if (request.content) await edit(token, id, [{ insertText: { location: { index: 1 }, text: request.content } }])
            return { id, url: link(id), title: String(made.name ?? request.title) }
        }
        case "template": {
            const copy = await call(token, `${DRIVE}/${encodeURIComponent(request.id)}/copy?supportsAllDrives=true&fields=id,name`, {
                method: "POST",
                body: JSON.stringify({ name: request.title, ...(request.folder && request.folder !== "root" ? { parents: [request.folder] } : {}) }),
            })
            const id = String(copy.id ?? "")
            if (!id) throw new NonRetriableError("Google did not say which document it made. Check your Drive.")
            const counts = request.pairs.length ? await edit(token, id, request.pairs.map(replaceRequest)) : []
            return { id, url: link(id), pdfUrl: `https://docs.google.com/document/d/${id}/export?format=pdf`, title: String(copy.name ?? request.title), replaced: counts.reduce((sum, count) => sum + count, 0) }
        }
        case "append": {
            await edit(token, request.id, [{ insertText: { endOfSegmentLocation: {}, text: request.text } }])
            return { id: request.id, url: link(request.id) }
        }
        case "replace": {
            const counts = await edit(token, request.id, request.pairs.map(replaceRequest))
            return { id: request.id, url: link(request.id), replaced: counts.reduce((sum, count) => sum + count, 0) }
        }
        case "read": {
            const doc = await call(token, `${DOCS}/${encodeURIComponent(request.id)}`, {}, false)
            const text = readText(doc.body)
            return { id: request.id, url: link(request.id), title: String(doc.title ?? ""), text: text.slice(0, MAX_READ_CHARS), truncated: text.length > MAX_READ_CHARS }
        }
    }
}

type Element = { paragraph?: { elements?: { textRun?: { content?: string } }[] }; table?: { tableRows?: { tableCells?: { content?: Element[] }[] }[] } }

/** The plain text of a document body: paragraphs, and the cells of tables (a tab between cells, a line between rows). */
export function readText(body: unknown): string {
    const content = ((body as { content?: Element[] } | undefined)?.content ?? [])
    const walk = (elements: Element[]): string => elements.map((element) => {
        if (element.paragraph) return (element.paragraph.elements ?? []).map((item) => item.textRun?.content ?? "").join("")
        if (element.table) return (element.table.tableRows ?? []).map((row) => (row.tableCells ?? []).map((cell) => walk(cell.content ?? []).replace(/\n$/, "")).join("\t") + "\n").join("")
        return ""
    }).join("")
    return walk(content)
}
