import { NonRetriableError } from "inngest"
import prisma from "@/lib/db"
import { getCredentialValue } from "@/features/credentials/server/get-credential-value"
import { RedisError, withRedis } from "@/features/databases/server/redis"
import { withNodeStatus } from "@/features/executions/lib/node-status"
import type { NodeExecutor, NodeExecutorParams } from "@/features/executions/types"
import { RedisPlanError, emptyResult, execute, planRedis } from "./commands"
import { isRepeatUnsafe, redisProblem, toRedisData, type RedisData } from "./config"

type Params = NodeExecutorParams<Partial<RedisData>>

/** What a step may hand on: it is kept in the run, which can only hold so much. */
const MAX_RESULT_BYTES = 3_000_000

/** The kinds of trouble that a second try would only meet again. */
const PERMANENT = new Set(["address", "auth", "command", "protocol", "too-big"])

/**
 * Redis: saves and reads keys, counters, lists and fields in the person's own Redis, or publishes a message. The
 * command is built first (commands.ts), so a setting or a value that can't be used stops the step before anything is
 * sent. It runs in one step of the run, so a replay never runs it twice, and the connection URL (it holds the
 * password) is read inside that step and never returned from it: what a step returns is kept by Inngest.
 * See documentation/SUPABASE_AND_REDIS_NODES.md.
 */
export const redisExecutor: NodeExecutor<Partial<RedisData>> = (params) =>
    withNodeStatus(params.step, params.nodeId, "Could not reach Redis", () => run(params))

/** The connection URL the step uses. Called inside the step that connects. */
async function load(workflowId: string, credentialId: string) {
    const owner = await prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true } })
    if (!owner) throw new NonRetriableError("Workflow was not found.")

    let url: string | null
    try {
        url = await getCredentialValue(credentialId, owner.userId, "REDIS")
    } catch (error) {
        throw new NonRetriableError("The saved Redis connection could not be read. Save it again under Credentials.", { cause: error })
    }
    if (!url) throw new NonRetriableError("The Redis connection chosen in this step was deleted. Choose another in the step's settings and save the workflow.")
    return url
}

/** What to throw for a failed command: trouble that won't change stops the step, trouble that may pass is tried again. */
function toStepError(error: unknown, config: RedisData): Error {
    if (error instanceof RedisPlanError) return new NonRetriableError(`Redis: ${error.message}`, { cause: error })
    if (!(error instanceof RedisError)) return error instanceof Error ? error : new Error("Redis: the command failed.")
    const message = `Redis: ${error.message}`
    if (PERMANENT.has(error.kind)) return new NonRetriableError(message, { cause: error })
    // No answer came back, so the command may have been carried out: doing it again could add twice or send twice.
    if (error.maybeApplied && isRepeatUnsafe(config)) {
        return new NonRetriableError(`${message} It may or may not have been done: check Redis before running this again.`, { cause: error })
    }
    return new Error(message, { cause: error })
}

async function run({ data, nodeId, workflowId, context, step, report }: Params) {
    const config = toRedisData(data)
    // Bad settings won't get better on a retry.
    const problem = redisProblem(config)
    if (problem) throw new NonRetriableError(`Redis: ${problem.message}`)

    let plan: ReturnType<typeof planRedis>
    try {
        plan = planRedis(config, context)
    } catch (error) {
        if (error instanceof RedisPlanError) throw new NonRetriableError(`Redis: ${error.message}`, { cause: error })
        throw error
    }

    // Recorded before connecting, so a failed step still shows what was asked of Redis.
    report?.({ input: plan.summary })

    const command = plan.command
    // Nothing to do (an empty list of keys to delete): no connection, and the step succeeds.
    if (!command) return { ...context, [config.variableName]: emptyResult(config.action) }

    const result = await step.run(`redis-${nodeId}`, async () => {
        const url = await load(workflowId, config.credentialId)
        try {
            const output = await withRedis(url, (session) => execute(command, (args) => session.command(args)))
            const size = JSON.stringify(output).length
            if (size > MAX_RESULT_BYTES) {
                throw new RedisPlanError(`The result is ${(size / 1_000_000).toFixed(1)} MB, more than a step can keep (${MAX_RESULT_BYTES / 1_000_000} MB). Ask for fewer items.`)
            }
            return output
        } catch (error) {
            throw toStepError(error, config)
        }
    })

    return { ...context, [config.variableName]: result }
}
