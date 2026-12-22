import "server-only"
import { NonRetriableError, RetryAfterError } from "inngest"
import type { NodeExecutorParams } from "@/features/executions/types"
import { planNotion, runNotionPlan } from "./actions"
import { NotionError, type NotionClient } from "./client"
import { notionProblem, toNotionData, type NotionData } from "./config"
import { NotionInputError } from "./properties"

/** What the step needs from the outside: the token, and a way to reach Notion. Tests replace both. */
export type NotionStepDeps = {
    loadToken: (workflowId: string, credentialId: string) => Promise<string>
    createClient: (token: string) => NotionClient
}

/** Kinds of trouble that a second try would only meet again. */
const PERMANENT = new Set(["auth", "forbidden", "block_limit", "not_found", "invalid", "too_large"])

/**
 * What to throw for a failed call. Trouble that won't change stops the step; a change whose outcome is unknown is
 * never tried again; "slow down" is tried again when Notion says; anything else that may pass is tried again.
 */
export function toStepError(error: unknown): Error {
    if (error instanceof NotionInputError) return new NonRetriableError(`Notion: ${error.message}`, { cause: error })
    if (!(error instanceof NotionError)) return error instanceof Error ? error : new Error("Notion: the request failed.")
    const message = `Notion: ${error.message}`
    if (PERMANENT.has(error.kind) || error.maybeApplied) return new NonRetriableError(message, { cause: error })
    if (error.kind === "rate_limited" || error.kind === "busy") return new RetryAfterError(message, error.retryAfterMs ?? 60_000, { cause: error })
    return new Error(message, { cause: error })
}

/**
 * Notion: adds, reads, changes and finds pages and database items with the person's own integration token. The
 * settings and {{variables}} are checked first, so nothing is sent for a step that can't work. Every request is made
 * from one step of the run, so a replay never sends a change twice, and the token is read inside that step and never
 * returned from it: what a step returns is kept by Inngest. See documentation/NOTION_NODE.md.
 */
export async function runNotionStep({ data, nodeId, workflowId, context, step, report }: NodeExecutorParams<Partial<NotionData>>, deps: NotionStepDeps) {
    const config = toNotionData(data)
    // Bad settings won't get better on a retry.
    const problem = notionProblem(config)
    if (problem) throw new NonRetriableError(`Notion: ${problem.message}`)

    let plan: ReturnType<typeof planNotion>
    try {
        plan = planNotion(config, context)
    } catch (error) {
        throw toStepError(error)
    }

    // Recorded before anything is sent, so a failed step still shows what was asked of Notion.
    report?.({ input: plan.summary })

    const result = await step.run(`notion-${nodeId}`, async () => {
        const token = await deps.loadToken(workflowId, config.credentialId)
        try {
            return await runNotionPlan(plan, deps.createClient(token))
        } catch (error) {
            throw toStepError(error)
        }
    })

    return { ...context, [config.variableName]: result }
}
