/** Calls to the routes behind the quests, which work in the person's own database. */
import { localDay } from "@/features/learning/lib/dates"
import type { Outcome } from "../lib/quest"
import { clockHere } from "../lib/clock"
import type { Board, Move, Quest, QuestDraft, TalkMessage } from "../types"

/** Something the person can be told as it is. */
export class QuestsProblem extends Error {
  constructor(
    message: string,
    /** The status of the answer. 0: there was none. */
    readonly status: number
  ) {
    super(message)
    this.name = "QuestsProblem"
  }
}

/** The database is not connected any more, so the page has to ask for it. */
export const isLost = (error: unknown) =>
  error instanceof QuestsProblem && error.status === 424

export const zoneHere = () => Intl.DateTimeFormat().resolvedOptions().timeZone

async function post<T>(
  body: Record<string, unknown>,
  { path = "", signal }: { path?: string; signal?: AbortSignal } = {}
): Promise<T> {
  const response = await fetch(`/api/campaign/quests${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  }).catch((error) => {
    if (signal?.aborted) throw error
    throw new QuestsProblem(
      "I can't reach the server. Check your connection, and try again.",
      0
    )
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result)
    throw new QuestsProblem(
      result?.error ??
        (response.status === 504
          ? "That took too long. Try again."
          : "Something went wrong. Try again."),
      response.status
    )
  return result as T
}

const today = () => localDay()

export const openBoard = () =>
  post<Board>({ action: "board", today: today(), zone: zoneHere() })

/** `from`: the message of Pika they were suggested in, and which of its suggestions they are. */
export const createQuests = (
  drafts: QuestDraft[],
  from?: { message: number; taken: string[] }
) =>
  post<{ quests: Quest[] }>({ action: "create", today: today(), drafts, from })

export const updateQuest = (id: string, draft: QuestDraft) =>
  post<Outcome>({ action: "update", today: today(), id, draft })

export const tickItem = (id: string, item: string, done: boolean) =>
  post<Outcome>({ action: "tick", today: today(), id, item, done })

export const moveSteps = (moves: Move[]) =>
  post<{ quests: Quest[] }>({ action: "move", moves })

export const pauseQuest = (id: string, paused: boolean) =>
  post<Outcome>({ action: "pause", id, paused })

export const removeQuest = (id: string) => post({ action: "remove", id })

export const saveAbout = (about: string) =>
  post<{ about: string }>({ action: "about", about })

export const setCalendar = (id: string, on: boolean) =>
  post<{ quest: Quest; problem: string | null }>({
    action: "calendar",
    id,
    on,
    zone: zoneHere(),
  })

export const takeOffer = (message: number, items: string[]) =>
  post<{ outcomes: Outcome[]; about: string | null }>({
    action: "take",
    today: today(),
    message,
    items,
  })

export const changeDatabase = (id: string, bring: boolean) =>
  post({ action: "database", id, bring })

export const openTalk = () =>
  post<{ messages: TalkMessage[] }>({ action: "talk" })

export const clearTalk = () => post({ action: "clear-talk" })

export const sayToPika = (text: string, signal: AbortSignal) =>
  post<{ said: TalkMessage; answer: TalkMessage; note: string }>(
    { ...clockHere(), text },
    { path: "/talk", signal }
  )
