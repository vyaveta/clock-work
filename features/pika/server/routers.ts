import { TRPCError } from "@trpc/server"
import z from "zod"
import { CREDENTIAL_TYPES } from "@/features/credentials/credential-types"
import { createTRPCRouter, pageProcedure, protectedProcedure } from "@/trpc/init"
import { VOICE_PAGES } from "@/features/sidebar/lib/hidden"
import { ServiceError } from "../lib/chain"
import { SERVICES, serviceFor, type Job, type Voice } from "../services"
import { LANGUAGE, readSettings } from "../settings"
import { keyOf } from "./keys"
import { loadSetup } from "./setup"
import { rest, storeSettings, wake } from "./state"
import { elevenLabsVoices, googleVoices } from "./voices"

const JOBS = Object.keys(SERVICES) as [Job, ...Job[]]

const named = z.object({
  job: z.enum(JOBS),
  service: z.string().max(40),
})

function known({ job, service }: z.infer<typeof named>) {
  const found = serviceFor(job, service)
  if (!found)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Pika doesn't know that service.",
    })
  return found.id
}

export const pikaRouter = createTRPCRouter({
  /** How the account has set up Pika, the keys it could use, and which services are resting. */
  setup: protectedProcedure.query(({ ctx }) => loadSetup(ctx.auth.user.id)),

  save: pageProcedure(...VOICE_PAGES)
    .input(z.object({ settings: z.unknown() }))
    .mutation(async ({ ctx, input }) => {
      const settings = readSettings(input.settings)
      if (!(await storeSettings(ctx.auth.user.id, settings)))
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "Pika's settings can't be saved until the app's database is updated. Run: npx prisma migrate deploy",
        })
      return settings
    }),

  /** Tries a resting service again now. */
  wake: pageProcedure(...VOICE_PAGES)
    .input(named)
    .mutation(({ ctx, input }) =>
      wake(ctx.auth.user.id, input.job, known(input))
    ),

  /** Notes what the browser found out by itself: a live conversation that ended because the allowance ran out. */
  rest: pageProcedure(...VOICE_PAGES)
    .input(
      named.extend({
        credentialId: z.string().max(100).nullable(),
        reason: z.enum(["quota", "key", "setup", "busy"]),
      })
    )
    .mutation(({ ctx, input }) =>
      rest(ctx.auth.user.id, input.job, known(input), input.credentialId, {
        reason: input.reason,
        message: "",
      })
    ),

  /** The voices to pick from, for the services whose voices depend on the account. */
  voices: pageProcedure(...VOICE_PAGES)
    .input(
      z.object({
        service: z.enum(["elevenlabs", "google"]),
        credentialId: z.string().max(100).nullable(),
        language: z.string().max(20).regex(LANGUAGE).or(z.literal("")),
      })
    )
    .query(
      async ({
        ctx,
        input,
      }): Promise<{ voices: Voice[]; problem: string | null }> => {
        try {
          const key = await keyOf(
            ctx.auth.user.id,
            "speak",
            input.service,
            input.credentialId
          )
          const voices =
            input.service === "google"
              ? await googleVoices(key.value, input.language || "en-US")
              : await elevenLabsVoices(key.value)
          return {
            voices,
            problem: voices.length
              ? null
              : input.service === "google"
                ? "Google has no voice for this language."
                : `This account has no voices yet. Make one with Voice Design on ${CREDENTIAL_TYPES.ELEVENLABS.label}, which is free.`,
          }
        } catch (error) {
          if (error instanceof ServiceError)
            return { voices: [], problem: error.message }
          throw error
        }
      }
    ),
})
