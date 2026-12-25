/** Reading what is in someone's database. It is theirs, so anything can have happened to it in the meantime. */
import z from "zod"
import { AREA_IDS, EFFORT_IDS } from "../options"
import type { Offer, Quest } from "../types"
import { draftShape, stepShape } from "./draft"
import { isDay, isTime } from "./days"

const day = z.string().refine(isDay).nullable().catch(null)
const time = z.string().refine(isTime).nullable().catch(null)
const minutes = z.number().int().positive().nullable().catch(null)
const text = z.string().catch("")

const questShape = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  why: text,
  area: z.enum(AREA_IDS).catch("other"),
  effort: z.enum(EFFORT_IDS).catch("medium"),
  kind: z.enum(["goal", "routine"]),
  steps: z.array(
    z.object({
      id: z.string().min(1),
      title: z.string(),
      due: day,
      time,
      minutes,
      done: day,
    })
  ),
  routine: z
    .object({
      days: z.array(z.number().int().min(0).max(6)),
      time,
      minutes,
      from: z.string().refine(isDay),
      until: day,
      log: z.array(z.string().refine(isDay)).catch([]),
    })
    .nullable(),
  due: day,
  remind: z.boolean().catch(true),
  link: z
    .union([
      z.object({ to: z.literal("jobs") }),
      z.object({ to: z.literal("learning"), subject: z.string() }),
    ])
    .nullable()
    .catch(null),
  status: z.enum(["active", "paused", "done"]).catch("active"),
  finished: day,
  calendar: z
    .object({
      calendarId: z.string().min(1),
      zone: z.string().min(1),
      key: z.string().min(1),
      events: z.record(
        z.string(),
        z.object({ id: z.string(), sent: z.string() })
      ),
      problem: z.string().nullable().catch(null),
    })
    .nullable()
    .catch(null),
  createdAt: text,
})

/** Null for something that can't be a quest any more. */
export const readQuest = (value: unknown): Quest | null =>
  questShape.safeParse(value).data ?? null

const label = z.string().catch("")
const offerShape = z.object({
  quests: z.array(draftShape).catch([]),
  changes: z
    .array(
      z.discriminatedUnion("do", [
        z.object({
          do: z.literal("done"),
          quest: z.string(),
          step: z.string().nullable(),
          label,
        }),
        z.object({
          do: z.literal("move"),
          quest: z.string(),
          step: z.string(),
          due: z.string().refine(isDay),
          time,
          label,
        }),
        z.object({
          do: z.literal("add"),
          quest: z.string(),
          steps: z.array(stepShape),
          label,
        }),
      ])
    )
    .catch([]),
  remember: text,
  taken: z.array(z.string()).catch([]),
})

export const readOffer = (value: unknown): Offer | undefined =>
  offerShape.safeParse(value).data
