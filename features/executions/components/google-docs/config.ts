/**
 * Google Docs step settings, shared by the dialog, the canvas card and the run. Written up in
 * documentation/GOOGLE_DOCS_NODE.md; keep the two in step.
 *
 * The document and the folder are saved as `driveFile` and `driveFolder`, the names the Google Drive step uses, so
 * a shared workflow clears them the same way (features/explore/server/public-data.ts).
 */
import { parseDriveId } from "../google-drive/config"
import { HAS_VARIABLE } from "../for-each/config"

export type DocsOperation = "create" | "template" | "append" | "replace" | "read"

export const DOCS_OPERATIONS: { value: DocsOperation; label: string; hint: string }[] = [
    { value: "create", label: "Create a document", hint: "Makes a new document, with text in it if you like." },
    { value: "template", label: "Fill in a template", hint: "Copies a template document and replaces its placeholders, like [name] or [date], with values. The template itself is not changed." },
    { value: "append", label: "Add text to the end", hint: "Adds text at the end of an existing document." },
    { value: "replace", label: "Find and replace", hint: "Replaces text in an existing document. Every match is replaced." },
    { value: "read", label: "Read a document", hint: "Gets the document's text, for later steps." },
]
export const docsOperation = (value: DocsOperation) => DOCS_OPERATIONS.find((item) => item.value === value) ?? DOCS_OPERATIONS[0]

export type DocsPair = { id: string; find: string; replaceWith: string }

export type GoogleDocsData = {
    variableName: string
    operation: DocsOperation
    /** The document to change or read, or the template to copy: a link or an id. Saved as `driveFile`. */
    driveFile: string
    /** Where a new document goes: a folder link or id. Empty means the top of My Drive. Saved as `driveFolder`. */
    driveFolder: string
    /** The new document's name (create, template). */
    title: string
    /** The text of a new document, or the text to add. */
    content: string
    /** Start the added text on a new line. */
    newLine: boolean
    /** Placeholders and what replaces them (template, replace). `find` is exact text, not a variable. */
    pairs: DocsPair[]
}

export const MAX_PAIRS = 30
export const MAX_CONTENT = 100_000
export const MAX_READ_CHARS = 100_000

export const blankPair = (id: string): DocsPair => ({ id, find: "", replaceWith: "" })

export const DEFAULT_DOCS: GoogleDocsData = {
    variableName: "doc",
    operation: "create",
    driveFile: "",
    driveFolder: "",
    title: "",
    content: "",
    newLine: true,
    pairs: [],
}

const text = (value: unknown, fallback = "") => (typeof value === "string" ? value : fallback)

export function toGoogleDocsData(raw: unknown): GoogleDocsData {
    const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
    const ids = new Set<string>()
    const pairs = (Array.isArray(data.pairs) ? data.pairs : []).slice(0, MAX_PAIRS).map((item, index): DocsPair => {
        const pair = (item && typeof item === "object" ? item : {}) as Record<string, unknown>
        let id = text(pair.id) || `pair-${index}`
        if (ids.has(id)) id = `${id}-${index}`
        ids.add(id)
        return { id, find: text(pair.find), replaceWith: text(pair.replaceWith) }
    })
    return {
        variableName: text(data.variableName, DEFAULT_DOCS.variableName),
        operation: DOCS_OPERATIONS.some((item) => item.value === data.operation) ? data.operation as DocsOperation : DEFAULT_DOCS.operation,
        driveFile: text(data.driveFile).trim(),
        driveFolder: text(data.driveFolder).trim(),
        title: text(data.title),
        content: text(data.content),
        newLine: data.newLine !== false,
        pairs,
    }
}

export type DocsField = "variableName" | "driveFile" | "driveFolder" | "title" | "content" | "pairs"

/** The first thing wrong with a step's settings, or null. Variables are only known during a run, so they pass here. */
export function docsProblem(data: GoogleDocsData): { field: DocsField; message: string } | null {
    const problem = (field: DocsField, message: string) => ({ field, message })
    if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(data.variableName)) return problem("variableName", "Use letters, numbers and underscores, starting with a letter.")
    const { operation } = data
    if (operation !== "create") {
        if (!data.driveFile) return problem("driveFile", operation === "template" ? "Enter the template document's link or id." : "Enter the document's link or id.")
        if (!HAS_VARIABLE.test(data.driveFile) && !parseDriveId(data.driveFile)) return problem("driveFile", "That is not a document link or id. Copy the link from the document's address bar.")
    }
    if ((operation === "create" || operation === "template") && data.driveFolder && !HAS_VARIABLE.test(data.driveFolder) && !parseDriveId(data.driveFolder)) {
        return problem("driveFolder", "That is not a folder link or id. Open the folder in Drive and copy its link.")
    }
    if ((operation === "create" || operation === "template") && !data.title.trim()) return problem("title", "Give the document a name.")
    if (operation === "append" && !data.content) return problem("content", "Write the text to add.")
    if (data.content.length > MAX_CONTENT) return problem("content", `That is too long: up to ${MAX_CONTENT.toLocaleString()} characters.`)
    if (operation === "template" || operation === "replace") {
        const used = data.pairs.filter((pair) => pair.find || pair.replaceWith)
        if (!used.length) return problem("pairs", "Add at least one placeholder to replace.")
        if (used.some((pair) => !pair.find)) return problem("pairs", "Every row needs the text to find, like [name].")
        if (used.some((pair) => pair.find.length > 200)) return problem("pairs", "The text to find can be up to 200 characters.")
    }
    return null
}

export const DOCS_OUTPUTS: Record<DocsOperation, [path: string, description: string][]> = {
    create: [["id", "The new document's id"], ["url", "A link that opens it"], ["title", "Its name"]],
    template: [["id", "The new document's id"], ["url", "A link that opens it"], ["pdfUrl", "A link that downloads it as a PDF, for people with access"], ["replaced", "How many placeholders were replaced"]],
    append: [["id", "The document's id"], ["url", "A link that opens it"]],
    replace: [["id", "The document's id"], ["url", "A link that opens it"], ["replaced", "How many matches were replaced"]],
    read: [["text", "The document's text"], ["title", "Its name"], ["id", "Its id"], ["url", "A link that opens it"]],
}

export function describeGoogleDocs(data: GoogleDocsData) {
    return docsProblem(data) ? "Double-click to set up" : docsOperation(data.operation).label
}
