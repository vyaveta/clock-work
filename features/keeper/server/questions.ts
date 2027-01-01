import "server-only"
import { createHash, timingSafeEqual } from "node:crypto"
import { LearningError } from "@/features/learning/server/errors"
import { decrypt, encrypt } from "@/lib/encryption"
import { getMongoDatabase } from "@/lib/mongodb"
import type { Attempts, QuestionsAsked, QuestionsSetup } from "../types"
import {
  isWaiting,
  NO_TRIES,
  spendOne,
  triesLeft,
  waitText,
  type Tries,
} from "./tries"

/**
 * The app's half of the three questions, in the app's own database: the half of a key, and how often someone may try.
 * It is kept apart from the locks on purpose. Whoever copies the person's database has the lock without this half, and
 * whoever copies the app's has this half without the lock.
 */

type QuestionsDoc = {
  _id: string
  userId: string
  salt: string
  rounds: number
  /** Encrypted: what someone asks themselves says something about them. */
  questions: string
  proofHash: string
  /** Encrypted. */
  share: string
  createdAt: Date
}
type TriesDoc = Tries & {
  /** The person's id. */
  _id: string
  opened: Date | null
  wrong: Date | null
  times: number
}

const questionsOf = async () =>
  (await getMongoDatabase()).collection<QuestionsDoc>("keeper_questions")
const triesOf = async () =>
  (await getMongoDatabase()).collection<TriesDoc>("keeper_tries")

/** Of random bytes, so there is nothing to guess and no need for a slow one. */
export const hashOf = (proof: string) =>
  createHash("sha256").update(proof).digest("hex")
const isSame = (one: string, other: string) =>
  one.length === other.length &&
  timingSafeEqual(Buffer.from(one), Buffer.from(other))

export async function keepQuestions(
  userId: string,
  { id, salt, rounds, questions, proof, share }: QuestionsSetup
) {
  await (
    await questionsOf()
  ).insertOne({
    _id: id,
    userId,
    salt,
    rounds,
    questions: encrypt(JSON.stringify(questions)),
    proofHash: hashOf(proof),
    share: encrypt(share),
    createdAt: new Date(),
  })
}

/** Takes away every set of questions of someone but the one that is used. */
export async function forgetOthers(userId: string, but: string | null) {
  await (
    await questionsOf()
  ).deleteMany({ userId, ...(but ? { _id: { $ne: but } } : {}) })
}

const find = async (userId: string, id: string) =>
  (await questionsOf()).findOne({ _id: id, userId })

const GONE =
  "The questions for this vault are not here any more. Use your master password or your recovery key."

/** What is asked, without anything that gives an answer away. */
export async function askedOf(
  userId: string,
  id: string
): Promise<QuestionsAsked & { left: number; wait: string | null }> {
  const [found, tries] = await Promise.all([
    find(userId, id),
    triesOf().then((all) => all.findOne({ _id: userId })),
  ])
  if (!found) throw new LearningError(GONE, 404)
  const now = Date.now()
  const used = tries ?? NO_TRIES
  return {
    id,
    salt: found.salt,
    rounds: found.rounds,
    questions: JSON.parse(decrypt(found.questions)) as string[],
    left: triesLeft(used, now),
    wait: isWaiting(used, now) ? waitText(used.until, now) : null,
  }
}

const isDouble = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 11000

/** Writes one try down. Only the one who still finds it as it was gets it, so tries at the same time count as well. */
async function takeTry(userId: string): Promise<Tries> {
  const all = await triesOf()
  for (let attempt = 0; attempt < 8; attempt++) {
    const now = Date.now()
    const found = await all.findOne({ _id: userId })
    if (found && isWaiting(found, now))
      throw new LearningError(
        `Too many wrong answers. You can try again ${waitText(found.until, now)}. Your master password and your recovery key still work.`,
        429
      )
    const next = spendOne(found ?? NO_TRIES, now)
    const wrong = {
      ...next,
      wrong: new Date(now),
      times: (found?.times ?? 0) + 1,
    }
    if (found) {
      const { count, rounds, until } = found
      const { matchedCount } = await all.updateOne(
        { _id: userId, count, rounds, until },
        { $set: wrong }
      )
      if (matchedCount) return next
      continue
    }
    try {
      await all.insertOne({ _id: userId, ...wrong, opened: null })
      return next
    } catch (error) {
      if (!isDouble(error)) throw error
    }
  }
  throw new LearningError("Too many tries at once. Wait a moment.", 429)
}

/** The server's half of the key, for the right answers. */
export async function answer(
  userId: string,
  id: string,
  proof: string
): Promise<{ share: string }> {
  const found = await find(userId, id)
  if (!found) throw new LearningError(GONE, 404)
  const tries = await takeTry(userId)
  if (!isSame(hashOf(proof), found.proofHash)) {
    const now = Date.now()
    const left = triesLeft(tries, now)
    throw new LearningError(
      left
        ? `Those answers don't match. You have ${left} ${left === 1 ? "try" : "tries"} left.`
        : `Those answers don't match. You can try again ${waitText(tries.until, now)}.`,
      403
    )
  }
  // This one wasn't wrong, but the ones before it stay: the owner should hear of them.
  await (
    await triesOf()
  ).updateOne(
    { _id: userId },
    { $set: { ...NO_TRIES, opened: new Date() }, $inc: { times: -1 } }
  )
  return { share: decrypt(found.share) }
}

export async function attemptsOf(userId: string): Promise<Attempts | null> {
  const found = await (await triesOf()).findOne({ _id: userId })
  if (!found || (!found.opened && found.times < 1)) return null
  return {
    opened: found.opened?.toISOString() ?? null,
    wrong: found.times > 0 ? (found.wrong?.toISOString() ?? null) : null,
    times: found.times,
  }
}

/** They have read what happened at the questions. How long there is to wait doesn't change with it. */
export async function attemptsSeen(userId: string) {
  await (
    await triesOf()
  ).updateOne(
    { _id: userId },
    { $set: { opened: null, wrong: null, times: 0 } }
  )
}
