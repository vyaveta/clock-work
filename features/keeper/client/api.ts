/** Calls to app/api/secret-keeper. What goes through here is locked already (lib/crypto.ts). */
import { KEEPER_API } from "../options"
import type {
  LockedEntry,
  Locks,
  Opening,
  QuestionsAsked,
  QuestionsSetup,
  Vault,
} from "../types"

/** Something the person can be told as it is. */
export class KeeperProblem extends Error {
  constructor(
    message: string,
    /** The status of the answer. 0: there was none. */
    readonly status: number
  ) {
    super(message)
    this.name = "KeeperProblem"
  }
}

async function post<T = { done: true }>(
  body: Record<string, unknown>
): Promise<T> {
  const response = await fetch(KEEPER_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  }).catch(() => {
    throw new KeeperProblem(
      "The server can't be reached. Check your connection, and try again.",
      0
    )
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result)
    throw new KeeperProblem(
      result?.error ?? "Something went wrong. Try again.",
      response.status
    )
  return result as T
}

export const openVault = () => post<Opening>({ action: "open" })
export const createVault = (
  vault: Vault,
  opened: string,
  setup: QuestionsSetup
) => post({ action: "create", vault, opened, setup })
export const relock = (input: {
  vault: string
  opened: string
  locks: Partial<Locks>
  setup?: QuestionsSetup
}) => post({ action: "relock", ...input })
export const askQuestions = (id: string) =>
  post<QuestionsAsked & { left: number; wait: string | null }>({
    action: "questions",
    id,
  })
export const answerQuestions = async (id: string, proof: string) =>
  (await post<{ share: string }>({ action: "answer", id, proof })).share
export const attemptsSeen = () => post({ action: "seen" })
export const putEntry = (vault: string, entry: LockedEntry) =>
  post({ action: "put", vault, entry })
export const removeEntry = (id: string, version: number) =>
  post({ action: "remove", id, version })
export const eraseVault = () => post({ action: "erase", sure: "erase" })
export const chooseDatabase = (id: string) => post({ action: "database", id })

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Try again."
