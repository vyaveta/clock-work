import { NonRetriableError } from "inngest"
import prisma from "@/lib/db"
import { getCredential } from "@/features/credentials/server/get-credential-value"
import { SupabaseError, sendSupabase } from "@/features/databases/server/supabase"
import { withNodeStatus } from "@/features/executions/lib/node-status"
import type { NodeExecutor, NodeExecutorParams } from "@/features/executions/types"
import { MAX_RESULT_BYTES, isRepeatUnsafe, supabaseProblem, toSupabaseData, writesRows, type SupabaseData } from "./config"
import { PlanError, emptyResult, planSupabase, shapeResult } from "./request"

type Params = NodeExecutorParams<Partial<SupabaseData>>

/** The kinds of answer that a second try would only get again. */
const PERMANENT = new Set(["auth", "denied", "missing", "input", "conflict", "too-big"])

/**
 * Supabase: reads or writes rows of a table in the person's own project, or runs one of its functions. The request is
 * built first (request.ts), so a setting or a value that can't be used stops the step before anything is sent. It is
 * sent from one step of the run, so a replay never sends it twice, and the key is read inside that step and never
 * returned from it: what a step returns is kept by Inngest. See documentation/SUPABASE_AND_REDIS_NODES.md.
 */
export const supabaseExecutor: NodeExecutor<Partial<SupabaseData>> = (params) =>
    withNodeStatus(params.step, params.nodeId, "Could not reach Supabase", () => run(params))

/** The project and key the step uses. Called inside the step that sends the request. */
async function load(workflowId: string, credentialId: string) {
    const owner = await prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true } })
    if (!owner) throw new NonRetriableError("Workflow was not found.")

    let saved: Awaited<ReturnType<typeof getCredential>>
    try {
        saved = await getCredential(credentialId, owner.userId, "SUPABASE")
    } catch (error) {
        throw new NonRetriableError("The saved Supabase key could not be read. Save it again under Credentials.", { cause: error })
    }
    if (!saved) throw new NonRetriableError("The Supabase project chosen in this step was deleted. Choose another in the step's settings and save the workflow.")
    if (!saved.details.projectUrl) throw new NonRetriableError("The saved Supabase credential has no project URL. Save it again under Credentials.")
    return { projectUrl: saved.details.projectUrl, key: saved.value }
}

/** What to throw for a failed request: an answer that won't change stops the step, trouble that may pass is tried again. */
function toStepError(error: unknown, config: SupabaseData): Error {
    if (!(error instanceof SupabaseError)) return error instanceof Error ? error : new Error("Supabase: the request failed.")
    let message = `Supabase: ${error.message}`
    if (error.kind === "denied" && writesRows(config.action) && config.returnRows) {
        message += " If the key may change rows but not read them, turn off \"Get the saved rows back\" in this step."
    }
    if (PERMANENT.has(error.kind)) return new NonRetriableError(message, { cause: error })
    // No answer came back, so the rows may be saved already: adding them again could add them twice.
    if (error.maybeApplied && isRepeatUnsafe(config.action)) {
        const what = config.action === "rpc" ? "The function may or may not have run" : "The rows may or may not have been added"
        return new NonRetriableError(`${message} ${what}: check your project before running this again.`, { cause: error })
    }
    return new Error(message, { cause: error })
}

async function run({ data, nodeId, workflowId, context, step, report }: Params) {
    const config = toSupabaseData(data)
    // Bad settings won't get better on a retry.
    const problem = supabaseProblem(config)
    if (problem) throw new NonRetriableError(`Supabase: ${problem.message}`)

    let plan: ReturnType<typeof planSupabase>
    try {
        plan = planSupabase(config, context)
    } catch (error) {
        if (error instanceof PlanError) throw new NonRetriableError(`Supabase: ${error.message}`, { cause: error })
        throw error
    }

    // Recorded before sending, so a failed step still shows what was asked of Supabase.
    report?.({ input: plan.summary })

    const call = plan.call
    // Nothing to do (an empty list of rows to add): no request, and the step succeeds with no rows.
    if (!call) return { ...context, [config.variableName]: emptyResult(config) }

    const answer = await step.run(`supabase-${nodeId}`, async () => {
        const { projectUrl, key } = await load(workflowId, config.credentialId)
        try {
            return await sendSupabase({ projectUrl, key }, call, { maxBytes: MAX_RESULT_BYTES })
        } catch (error) {
            throw toStepError(error, config)
        }
    })

    return { ...context, [config.variableName]: shapeResult(config, answer.data) }
}
