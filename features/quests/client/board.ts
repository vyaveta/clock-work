/**
 * The quests on the page. What is pressed shows at once, and is saved in the person's database in the same order, one
 * after the other. What can't be saved is taken back. It knows nothing of React, so it can be tested.
 */
import { withDeeds } from "../lib/game"
import { moveStep, tick, type Outcome } from "../lib/quest"
import { rewardOf, type Reward } from "../lib/reward"
import type { Board, Move, Quest, QuestDraft } from "../types"
import { isLost, QuestsProblem } from "./api"

export type BoardState = {
  board: Board | null
  /** Why it couldn't be read. What was read before stays. */
  trouble: string | null
  loading: boolean
}

export const START: BoardState = { board: null, trouble: null, loading: true }

type Api = Pick<
  typeof import("./api"),
  | "openBoard"
  | "createQuests"
  | "updateQuest"
  | "tickItem"
  | "moveSteps"
  | "pauseQuest"
  | "removeQuest"
  | "saveAbout"
  | "setCalendar"
  | "takeOffer"
>

export type BoardEnv = {
  api: Api
  /** The person's own day. */
  today: () => string
  now: () => number
  /** Something was done: right away, before it is saved. `undo` takes a single tick back. */
  onReward: (reward: Reward, undo?: () => void) => void
  onTrouble: (message: string) => void
  /** There is no database any more. */
  onLost: () => void
  /** Does something in a while. What is asked for next takes its place. */
  later: (work: () => void, ms: number) => void
}

type Show = (board: Board) => Board

/** Someone can have changed things on another device since. */
const OLD_MS = 5 * 60_000
/** By then a change has mostly reached Google Calendar, or was refused there. */
const CALENDAR_MS = 6_000

const put = (board: Board, quests: Quest[]): Board => {
  const changed = new Map(quests.map((quest) => [quest.id, quest]))
  const known = new Set(board.quests.map(({ id }) => id))
  return {
    ...board,
    quests: [
      ...board.quests.map((quest) => changed.get(quest.id) ?? quest),
      ...quests.filter(({ id }) => !known.has(id)),
    ],
  }
}

const follow = (board: Board, { quest, earned, taken }: Outcome) =>
  withDeeds(put(board, [quest]), quest.id, earned, taken)

const messageOf = (error: unknown) =>
  error instanceof QuestsProblem
    ? error.message
    : "Something went wrong. Try again."

export function createBoard(env: BoardEnv) {
  /** As it is in the database, as far as we know. */
  let saved: Board | null = null
  /** What was changed on the page and isn't saved yet. */
  let pending: Show[] = []
  let state = START
  let line: Promise<unknown> = Promise.resolve()
  let reading: Promise<void> | null = null
  let readAt = 0
  const listeners = new Set<() => void>()

  function draw(patch: Partial<BoardState> = {}) {
    const board = saved && pending.reduce((now, show) => show(now), saved)
    state = { ...state, ...patch, board }
    listeners.forEach((listener) => listener())
  }

  function inLine<T>(work: () => Promise<T>): Promise<T> {
    const turn = line.then(work)
    line = turn.catch(() => undefined)
    return turn
  }

  /** Reads everything again, after what is still being saved. */
  function load(): Promise<void> {
    reading ??= inLine(async () => {
      draw({ loading: true })
      try {
        saved = await env.api.openBoard()
        readAt = env.now()
        draw({ loading: false, trouble: null })
      } catch (error) {
        if (isLost(error)) env.onLost()
        draw({ loading: false, trouble: messageOf(error) })
      }
    }).finally(() => {
      reading = null
    })
    return reading
  }

  function failed(error: unknown) {
    if (isLost(error)) env.onLost()
    env.onTrouble(messageOf(error))
    // It was changed or deleted somewhere else.
    if (error instanceof QuestsProblem && [404, 409].includes(error.status))
      void load()
  }

  /** The calendar follows after the answer, so what Google said to a change is only known by reading once more. */
  function lookAgain(before: Board | null) {
    const known = new Set(before?.quests)
    if (saved?.quests.some((quest) => quest.calendar && !known.has(quest)))
      env.later(() => void load(), CALENDAR_MS)
  }

  /** Shows a change at once, and then saves it. False when it had to be taken back. */
  async function quick<T>(
    show: Show,
    save: () => Promise<T>,
    settle: (board: Board, answer: T) => Board = (board) => board
  ): Promise<boolean> {
    pending = [...pending, show]
    draw()
    let done = false
    try {
      const answer = await inLine(save)
      const before = saved
      if (saved) saved = settle(show(saved), answer)
      lookAgain(before)
      done = true
    } catch (error) {
      failed(error)
    }
    pending = pending.filter((one) => one !== show)
    draw()
    return done
  }

  /** Saves a change first, where only the server knows what comes of it. Null when that didn't work. */
  async function slow<T>(
    save: () => Promise<T>,
    settle: (board: Board, answer: T) => Board
  ): Promise<T | null> {
    try {
      const answer = await inLine(save)
      const before = saved
      if (saved) saved = settle(saved, answer)
      lookAgain(before)
      draw()
      return answer
    } catch (error) {
      failed(error)
      return null
    }
  }

  function reward(
    before: Board | null,
    outcomes: Outcome[],
    undo?: () => void
  ) {
    const earned = outcomes.flatMap((outcome) => outcome.earned)
    if (before && state.board && earned.length)
      env.onReward(rewardOf(before, state.board, earned, env.today()), undo)
  }

  const store = {
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    load,
    /** The person came back to the page. */
    freshen() {
      if (saved && env.now() - readAt > OLD_MS) void load()
    },

    /** Ticks something off, or takes the tick back. */
    tick(id: string, item: string, done: boolean): Promise<boolean> {
      const before = state.board
      const today = env.today()
      const outcomeOn = (board: Board) => {
        const quest = board.quests.find((one) => one.id === id)
        return quest ? tick(quest, item, done, today) : null
      }
      const outcome = before && outcomeOn(before)
      if (!outcome || outcome.quest === before?.quests.find((q) => q.id === id))
        return Promise.resolve(false)
      const saving = quick(
        (board) => {
          const outcome = outcomeOn(board)
          return outcome ? follow(board, outcome) : board
        },
        () => env.api.tickItem(id, item, done),
        (board, { quest }) => put(board, [quest])
      )
      reward(before, [outcome], () => void store.tick(id, item, !done))
      return saving
    },

    /** Gives steps another day. */
    move: (moves: Move[]) =>
      quick(
        (board) =>
          put(
            board,
            board.quests.flatMap((quest) => {
              const mine = moves.filter((move) => move.quest === quest.id)
              return mine.length
                ? [
                    mine.reduce(
                      (now, { step, due, time }) =>
                        moveStep(now, step, due, time) ?? now,
                      quest
                    ),
                  ]
                : []
            })
          ),
        () => env.api.moveSteps(moves),
        (board, { quests }) => put(board, quests)
      ),

    pause: (id: string, paused: boolean) =>
      quick(
        (board) => ({
          ...board,
          quests: board.quests.map((quest) =>
            quest.id === id && quest.status !== "done"
              ? { ...quest, status: paused ? "paused" : "active" }
              : quest
          ),
        }),
        () => env.api.pauseQuest(id, paused),
        (board, { quest }) => put(board, [quest])
      ),

    remove: (id: string) =>
      quick(
        (board) => ({
          ...board,
          quests: board.quests.filter((quest) => quest.id !== id),
        }),
        () => env.api.removeQuest(id)
      ),

    /** The new quests, or null when they couldn't be saved. */
    create: async (
      drafts: QuestDraft[],
      from?: { message: number; taken: string[] }
    ) =>
      (
        await slow(
          () => env.api.createQuests(drafts, from),
          (board, { quests }) => put(board, quests)
        )
      )?.quests ?? null,

    async update(id: string, draft: QuestDraft): Promise<Quest | null> {
      const before = state.board
      const outcome = await slow(
        () => env.api.updateQuest(id, draft),
        (board, answer) => follow(board, answer)
      )
      if (outcome) reward(before, [outcome])
      return outcome?.quest ?? null
    },

    /** Puts a quest in Google Calendar, or takes it out. The answer says what went wrong there. */
    calendar: (id: string, on: boolean) =>
      slow(
        () => env.api.setCalendar(id, on),
        (board, { quest }) => put(board, [quest])
      ),

    about: async (about: string) =>
      (await slow(
        () => env.api.saveAbout(about),
        (board) => ({ ...board, about })
      )) !== null,

    /** Does what Pika suggested about quests that are there. */
    async take(message: number, items: string[]): Promise<boolean> {
      const before = state.board
      const answer = await slow(
        () => env.api.takeOffer(message, items),
        (board, { outcomes, about }) => ({
          ...outcomes.reduce(follow, board),
          about: about ?? board.about,
        })
      )
      if (answer) reward(before, answer.outcomes)
      return answer !== null
    },
  }
  return store
}

export type BoardStore = ReturnType<typeof createBoard>

/* Quests can also be made from elsewhere, like Pika's panel, while the page is open. */

const watchers = new Set<() => void>()
export const questsChanged = () => watchers.forEach((watch) => watch())
export const onQuestsChanged = (watch: () => void) => {
  watchers.add(watch)
  return () => {
    watchers.delete(watch)
  }
}
