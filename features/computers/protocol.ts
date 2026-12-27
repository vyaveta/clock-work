/**
 * What the app and the program on someone's own computer (worker/) say to each other. Both import this, so they
 * agree on names, shapes and times. Pure: no browser and no database. See documentation/MY_COMPUTER.md.
 */
import z from "zod"
import {
  readInput,
  readOutput,
  searchInput,
  searchOutput,
} from "@/features/executions/components/job-scraper/worker-contract"

/** Goes up when an older program can't talk to the app any more. That one is then told to update. */
export const CONTRACT = 1
export const CONTRACT_HEADER = "x-clock-work-contract"

/** Everything a computer can be asked to do. A program does nothing that isn't in its own copy of this list. */
export const TASKS = {
  "job-search": { input: searchInput, output: searchOutput },
  "job-pages": { input: readInput, output: readOutput },
} as const

export type TaskKind = keyof typeof TASKS
export type TaskInput<K extends TaskKind> = z.infer<(typeof TASKS)[K]["input"]>
export type TaskOutput<K extends TaskKind> = z.infer<
  (typeof TASKS)[K]["output"]
>
export const isTaskKind = (kind: string): kind is TaskKind =>
  Object.hasOwn(TASKS, kind)

export const MINUTE = 60_000
/** How long a computer has for a task it took. After that the task may be given out again. */
export const TASK_LIMIT_MS = 10 * MINUTE
/** How often a computer asks for work by itself: when it hears of new work at once, and when it doesn't. */
export const CHECK_MS = { live: 5 * MINUTE, slow: 45_000 }
/** A computer that asked this much later than it said still counts as on. */
export const GRACE_MS = 30_000
/** How many tasks a computer does at a time. */
export const ROOM = 2
/** Room for the largest result, below the 4.5 MB that Vercel lets through. */
export const MAX_RESULT_BYTES = 4_000_000

export const CODE_MINUTES = 15
export const MAX_COMPUTERS = 5
/** No 0 and O, no 1, I and L, and no U: easy to read out and to type. */
export const CODE_LETTERS = "23456789ABCDEFGHJKMNPQRSTVWXYZ"
export const CODE_LENGTH = 12
/** "K7QF3MXP9TWD" as "K7QF-3MXP-9TWD". */
export const showCode = (code: string) =>
  code.match(/.{1,4}/g)?.join("-") ?? code
/** A code as someone typed or pasted it. */
export const readCode = (typed: string) =>
  typed.toUpperCase().replace(/[^0-9A-Z]/g, "")

const short = (max: number) => z.string().trim().min(1).max(max)
const session = z.string().min(8).max(64)

/** Connects a computer with a code from Settings. The only request that has no key yet. */
export const linkRequest = z.object({
  code: short(40),
  name: short(60),
  platform: short(20),
  version: short(20),
})
export type LinkAnswer = {
  /** The computer's own key, sent with every other request. The app keeps only its hash. */
  key: string
  /** Whose account it is connected to, to show on the computer. */
  account: string
}

/** Asks for work, and says that the computer is on. */
export const nextRequest = z.object({
  /** This start of the program. The latest one counts; an earlier one is told to stop. */
  session,
  /** The first request since it started. */
  started: z.boolean(),
  /** What it is working on. Anything else it was given goes back in line. */
  working: z.array(z.string().max(64)).max(10),
  /** How many more tasks it can take. */
  room: z.number().int().min(0).max(5),
  /** Whether messages reach it at once. */
  live: z.boolean(),
  /** Asks for a message back, to find out whether they do. */
  echo: z.boolean(),
  version: short(20),
})
export type NextRequest = z.infer<typeof nextRequest>
export type NextAnswer = {
  tasks: { id: string; kind: string; input: unknown }[]
  /** When to ask again, if nothing is heard before. */
  againInMs: number
}

/** Hands in a task: what came of it, or why nothing did. */
export const finishRequest = z.union([
  z.object({ id: z.string().max(64), error: short(500) }),
  z.object({ id: z.string().max(64), result: z.unknown() }),
])

/** Someone in a browser on the same computer wants to see the live browser. Is this ticket from its owner? */
export const viewerRequest = z.object({ ticket: short(1_000) })

/** The program is being closed. */
export const stopRequest = z.object({ session })

/** Where to listen for messages. Null: not now, so it goes on asking. */
export type SocketAnswer = { url: string | null }

/**
 * What a message says: there is a task, someone checks whether the computer answers, or the answer to `echo`. It
 * never holds the task itself.
 */
export const WAKE_REASONS = ["task", "check", "echo"] as const
export type WakeReason = (typeof WAKE_REASONS)[number]
