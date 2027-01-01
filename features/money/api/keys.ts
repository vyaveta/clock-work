import "server-only"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { LearningError } from "@/features/learning/server/errors"
import { getMongoDatabase } from "@/lib/mongodb"
import { PER_MINUTE } from "./endpoints"

/**
 * Keys for other apps. A key is shown once, when it is made. Only its fingerprint is kept, so nobody who reads the
 * app's database can use one. It works on the payments of the admin who made it, and on nothing else.
 */

type KeyDoc = {
  /** SHA-256 of the key. It is 32 random bytes, so there is nothing to guess and no slow hash is needed. */
  _id: string
  id: string
  userId: string
  name: string
  /** The start of the key, to tell it apart in the list. */
  hint: string
  canWrite: boolean
  createdAt: Date
  expiresAt: Date | null
  lastUsedAt: Date | null
  calls: number
  /** Requests in the minute that is going on. */
  minute: { at: number; count: number }
}

export type ApiKey = {
  id: string
  name: string
  hint: string
  canWrite: boolean
  createdAt: string
  expiresAt: string | null
  lastUsedAt: string | null
  calls: number
}

const keys = async () =>
  (await getMongoDatabase()).collection<KeyDoc>("money_api_keys")

export const PREFIX = "cwk_"
export const fingerprint = (key: string) =>
  createHash("sha256").update(key).digest("hex")

const shown = (doc: KeyDoc): ApiKey => ({
  id: doc.id,
  name: doc.name,
  hint: doc.hint,
  canWrite: doc.canWrite,
  createdAt: doc.createdAt.toISOString(),
  expiresAt: doc.expiresAt?.toISOString() ?? null,
  lastUsedAt: doc.lastUsedAt?.toISOString() ?? null,
  calls: doc.calls,
})

const MOST_KEYS = 20

export const listKeys = async (userId: string): Promise<ApiKey[]> =>
  (await (await keys()).find({ userId }).sort({ createdAt: -1 }).toArray()).map(
    shown
  )

/** Makes a key. This is the only time that it can be read. */
export async function createKey(
  userId: string,
  {
    name,
    canWrite,
    days,
  }: { name: string; canWrite: boolean; days: number | null }
): Promise<{ key: string; info: ApiKey }> {
  const all = await keys()
  if ((await all.countDocuments({ userId })) >= MOST_KEYS)
    throw new LearningError(
      `You can have up to ${MOST_KEYS} keys. Revoke one you don't use.`,
      403
    )
  const key = `${PREFIX}${randomBytes(32).toString("base64url")}`
  const now = new Date()
  const doc: KeyDoc = {
    _id: fingerprint(key),
    id: randomUUID(),
    userId,
    name,
    hint: key.slice(0, PREFIX.length + 4),
    canWrite,
    createdAt: now,
    expiresAt: days ? new Date(now.getTime() + days * 86_400_000) : null,
    lastUsedAt: null,
    calls: 0,
    minute: { at: 0, count: 0 },
  }
  await all.insertOne(doc)
  return { key, info: shown(doc) }
}

/** The key stops working at once. */
export const revokeKey = async (userId: string, id: string) =>
  (await (await keys()).deleteOne({ userId, id })).deletedCount > 0

export type Caller = {
  userId: string
  keyId: string
  name: string
  canWrite: boolean
}

/**
 * Who a key belongs to, and whether it may go on. Looked up and counted in one step, so that many requests at the same
 * moment can't all slip past the limit.
 */
export async function useKey(
  key: string,
  now = new Date()
): Promise<
  | { kind: "ok"; caller: Caller }
  | { kind: "unknown" }
  | { kind: "busy"; seconds: number }
> {
  if (!key.startsWith(PREFIX) || key.length > 100) return { kind: "unknown" }
  const at = Math.floor(now.getTime() / 60_000)
  const doc = await (
    await keys()
  ).findOneAndUpdate(
    {
      _id: fingerprint(key),
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    },
    [
      {
        $set: {
          calls: { $add: ["$calls", 1] },
          lastUsedAt: now,
          minute: {
            at,
            count: {
              $cond: [
                { $eq: ["$minute.at", at] },
                { $add: ["$minute.count", 1] },
                1,
              ],
            },
          },
        },
      },
    ],
    { returnDocument: "after" }
  )
  if (!doc) return { kind: "unknown" }
  if (doc.minute.count > PER_MINUTE)
    return {
      kind: "busy",
      seconds: Math.max(
        1,
        Math.ceil(((at + 1) * 60_000 - now.getTime()) / 1000)
      ),
    }
  return {
    kind: "ok",
    caller: {
      userId: doc.userId,
      keyId: doc.id,
      name: doc.name,
      canWrite: doc.canWrite,
    },
  }
}
