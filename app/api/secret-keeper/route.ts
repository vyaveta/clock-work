import { headers } from "next/headers"
import z from "zod"
import * as keeper from "@/features/keeper/server/service"
import { KEEPER_PAGE, LIMITS } from "@/features/keeper/options"
import { ROUNDS } from "@/features/keeper/lib/crypto"
import { LearningError } from "@/features/learning/server/errors"
import { auth } from "@/lib/auth"
import { refuseHidden } from "@/lib/page-access"

// A database on a free plan can take a few seconds to wake up.
export const maxDuration = 30

const text64 = (most: number) =>
  z
    .string()
    .min(1)
    .max(most)
    .regex(/^[\w-]+$/)
const id = text64(40)
const locked = { iv: text64(40), data: text64(200) }
const rounds = z.int().min(ROUNDS).max(5_000_000)
const proof = text64(60)

const master = z.object({ ...locked, salt: text64(60), rounds })
const recovery = z.object(locked)
const questions = z.object({ ...locked, id })
const setup = z.object({
  id,
  salt: text64(60),
  rounds,
  questions: z.array(z.string().trim().min(1).max(LIMITS.question)).length(3),
  proof,
  share: text64(60),
})

const request = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open") }),
  z
    .object({
      action: z.literal("create"),
      vault: z.object({
        id,
        locks: z.object({ master, recovery, questions }),
      }),
      opened: proof,
      setup,
    })
    .refine((input) => input.setup.id === input.vault.locks.questions.id),
  z
    .object({
      action: z.literal("relock"),
      vault: id,
      opened: proof,
      locks: z.object({ master, recovery, questions }).partial(),
      setup: setup.optional(),
    })
    // The app's half and its lock only work together.
    .refine((input) => input.setup?.id === input.locks.questions?.id),
  z.object({ action: z.literal("questions"), id }),
  z.object({ action: z.literal("answer"), id, proof }),
  z.object({ action: z.literal("seen") }),
  z.object({
    action: z.literal("put"),
    vault: id,
    entry: z.object({
      id,
      version: z.int().min(1).max(1_000_000),
      iv: text64(40),
      data: text64(LIMITS.locked),
    }),
  }),
  z.object({
    action: z.literal("remove"),
    id,
    version: z.int().min(1).max(1_000_000),
  }),
  z.object({ action: z.literal("erase"), sure: z.literal("erase") }),
  z.object({
    action: z.literal("database"),
    id: z.string().min(1).max(100),
  }),
])

function handle(userId: string, input: z.infer<typeof request>) {
  switch (input.action) {
    case "open":
      return keeper.open(userId)
    case "create":
      return keeper.create(userId, input)
    case "relock":
      return keeper.relock(userId, input)
    case "questions":
      return keeper.asked(userId, input.id)
    case "answer":
      return keeper.answer(userId, input.id, input.proof)
    case "seen":
      return keeper.seen(userId)
    case "put":
      return keeper.put(userId, input.vault, input.entry)
    case "remove":
      return keeper.remove(userId, input.id, input.version)
    case "erase":
      return keeper.erase(userId)
    case "database":
      return keeper.chooseDatabase(userId, input.id)
  }
}

const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } })

/** Everything about someone's vault. Only what is locked comes through here. */
export async function POST(request_: Request) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return answer({ error: "Sign in first." }, 401)
  const userId = session.user.id
  const refused = await refuseHidden(userId, KEEPER_PAGE)
  if (refused) return refused

  const parsed = request.safeParse(await request_.json().catch(() => null))
  // Without what was wrong with it: that could repeat what was sent.
  if (!parsed.success) return answer({ error: "That can't be saved." }, 400)
  try {
    return answer(await handle(userId, parsed.data))
  } catch (error) {
    if (error instanceof LearningError)
      return answer({ error: error.message }, error.status)
    console.error(
      "Secret Keeper: a request failed",
      error instanceof Error ? error.name : "Error"
    )
    return answer({ error: "Something went wrong. Try again." }, 500)
  }
}
