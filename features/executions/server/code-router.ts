import { TRPCError } from "@trpc/server"
import z from "zod"
import { createTRPCRouter, pageProcedure } from "@/trpc/init"
import { MAX_CODE_CHARS, MAX_TEST_DATA_CHARS } from "@/features/executions/components/code/config"
import { runUserCode, type SandboxResult } from "@/features/executions/components/code/sandbox"

/** Who has a test running, in this server instance: one at a time each, so the button can't be used to pile up work. */
const testing = new Set<string>()

const notAnObject: SandboxResult = { ok: false, error: { message: 'The test data must be a JSON object, like {"name": "Asha"}.' }, logs: [] }

export const codeRouter = createTRPCRouter({
    /** Runs a Code node's code on made-up data, for the "Run test" button. The same sandbox a real run uses. */
    test: pageProcedure("/workflows")
        .input(z.object({ code: z.string().min(1).max(MAX_CODE_CHARS), data: z.string().max(MAX_TEST_DATA_CHARS) }))
        .mutation(async ({ ctx, input }): Promise<SandboxResult> => {
            let data: unknown
            try {
                data = JSON.parse(input.data)
            } catch {
                return notAnObject
            }
            if (!data || typeof data !== "object" || Array.isArray(data)) return notAnObject

            const userId = ctx.auth.user.id
            if (testing.has(userId)) {
                throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "A test is still running. Wait for it to finish." })
            }
            testing.add(userId)
            try {
                return await runUserCode(input.code, data)
            } catch (error) {
                // The engine could not be started. The reason can name server paths, so it stays in the server's log.
                console.error("A Code test could not run", error)
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The code could not be run just now. Try again in a moment.", cause: error })
            } finally {
                testing.delete(userId)
            }
        }),
})
