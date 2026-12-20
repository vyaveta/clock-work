import Handlebars from "handlebars"
import { NonRetriableError } from "inngest"
import { withNodeStatus } from "@/features/executions/lib/node-status"
import type { NodeExecutor, NodeExecutorParams, WorkflowContext } from "@/features/executions/types"
import { getGoogleAccessToken } from "@/features/google/access-token"
import { errorText } from "@/features/meta/server/template"
import prisma from "@/lib/db"
import { parseDriveId } from "../google-drive/config"
import { DRIVE_SCOPE } from "../google-sheets/scope"
import { docsOperation, docsProblem, toGoogleDocsData, type GoogleDocsData } from "./config"
import { runDocsOperation, type DocsRequest } from "./docs-api"

type Params = NodeExecutorParams<Partial<GoogleDocsData>>

const fail = (message: string) => new NonRetriableError(`Google Docs: ${message}`)

/** Fills {{variables}} from earlier steps. Text is not HTML-escaped: it goes into the document as it is. */
function render(template: string, context: WorkflowContext, trim = true) {
    if (!template) return ""
    try {
        const value = Handlebars.compile(template, { noEscape: true })(context)
        return trim ? value.trim() : value
    } catch (error) {
        throw fail(`A {{variable}} in the step could not be read (${errorText(error, "unknown error")}).`)
    }
}

/** The settings with their variables filled in, as the call Google needs. Pure, so it is easy to test. */
export function buildDocsRequest(config: GoogleDocsData, context: WorkflowContext): DocsRequest {
    const id = () => {
        const text = render(config.driveFile, context)
        const found = parseDriveId(text)
        if (!found || found === "root") throw fail(text ? `"${text.slice(0, 60)}" is not a document link or id.` : "The document came out empty: a variable in it had no value.")
        return found
    }
    const folder = () => {
        const text = render(config.driveFolder, context)
        if (!text) return ""
        const found = parseDriveId(text)
        if (!found) throw fail(`"${text.slice(0, 60)}" is not a folder link or id.`)
        return found
    }
    const title = () => {
        const value = render(config.title, context)
        if (!value) throw fail("The document's name came out empty: a variable in it had no value.")
        return value.slice(0, 250)
    }
    // `find` is exact text: it is not a template, so a placeholder like {{name}} in a document is found as written.
    const pairs = () => config.pairs.filter((pair) => pair.find).map((pair) => ({ find: pair.find, replaceWith: render(pair.replaceWith, context, false) }))

    switch (config.operation) {
        case "create": return { operation: "create", title: title(), folder: folder(), content: render(config.content, context, false) }
        case "template": return { operation: "template", id: id(), title: title(), folder: folder(), pairs: pairs() }
        case "append": {
            const text = render(config.content, context, false)
            if (!text) throw fail("The text to add came out empty: a variable in it had no value.")
            return { operation: "append", id: id(), text: config.newLine ? `\n${text}` : text }
        }
        case "replace": return { operation: "replace", id: id(), pairs: pairs() }
        case "read": return { operation: "read", id: id() }
    }
}

/**
 * Google Docs: create a document, fill in a template, add text, find and replace, or read one, with the person's
 * own Google connection (the same Drive access the Google Drive step uses). A change is asked for once: when Google
 * does not answer, it may have been made, so the step stops and says so. See documentation/GOOGLE_DOCS_NODE.md.
 */
export const googleDocsExecutor: NodeExecutor<Partial<GoogleDocsData>> = (params) =>
    withNodeStatus(params.step, params.nodeId, "The Google Docs step failed", () => run(params))

async function run({ data, nodeId, workflowId, context, step, report }: Params) {
    const config = toGoogleDocsData(data)
    const problem = docsProblem(config)
    if (problem) throw fail(problem.message)
    const request = buildDocsRequest(config, context)

    report?.({
        input: {
            action: docsOperation(config.operation).label,
            ...("title" in request && request.title ? { title: request.title } : {}),
            ...("id" in request ? { document: request.id } : {}),
            ...("pairs" in request ? { placeholders: request.pairs.map((pair) => pair.find).join(", ") } : {}),
        },
    })

    const result = await step.run(`google-docs-${nodeId}`, async () => {
        const { userId } = await prisma.workFlow.findUniqueOrThrow({ where: { id: workflowId }, select: { userId: true } })
        const token = await getGoogleAccessToken(userId, DRIVE_SCOPE, "Connect Google and allow Drive access in the Google Docs step.")
        return runDocsOperation(token, request)
    })
    return { ...context, [config.variableName]: result }
}
