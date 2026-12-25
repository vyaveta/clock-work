/** What a quest may look like when it is saved, and turning a saved one back into something that can be edited. */
import z from "zod"
import { AREA_IDS, EFFORT_IDS, LIMITS } from "../options"
import type { Quest, QuestDraft } from "../types"
import { isDay, isTime } from "./days"

export const dayShape = z.string().refine(isDay, "That is not a date.")
export const timeShape = z.string().refine(isTime, "That is not a time.")
const minutes = z.int().min(5).max(LIMITS.minutes).nullable()

export const stepShape = z.object({
  id: z.string().min(1).max(40).optional(),
  title: z
    .string()
    .trim()
    .min(1, "Every step needs a few words.")
    .max(LIMITS.step, `Use at most ${LIMITS.step} characters for a step.`),
  due: dayShape.nullable(),
  time: timeShape.nullable(),
  minutes,
})

export const draftShape = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Give your quest a name.")
      .max(LIMITS.title, `Use at most ${LIMITS.title} characters.`),
    why: z.string().trim().max(LIMITS.why),
    area: z.enum(AREA_IDS),
    effort: z.enum(EFFORT_IDS),
    kind: z.enum(["goal", "routine"]),
    steps: z
      .array(stepShape)
      .max(LIMITS.steps, `A quest can have up to ${LIMITS.steps} steps.`),
    routine: z
      .object({
        days: z
          .array(z.int().min(0).max(6))
          .min(1, "Choose at least one day.")
          .max(7)
          .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
        time: timeShape.nullable(),
        minutes,
        until: dayShape.nullable(),
      })
      .nullable(),
    due: dayShape.nullable(),
    remind: z.boolean(),
    link: z
      .discriminatedUnion("to", [
        z.object({ to: z.literal("jobs") }),
        z.object({
          to: z.literal("learning"),
          subject: z.string().trim().min(1).max(100),
        }),
      ])
      .nullable(),
  })
  .refine(({ kind, routine }) => kind !== "routine" || routine !== null, {
    message: "Choose the days it comes round.",
    path: ["routine"],
  })

/** A quest that is there, as the form shows it. */
export const draftOf = (quest: Quest): QuestDraft => ({
  title: quest.title,
  why: quest.why,
  area: quest.area,
  effort: quest.effort,
  kind: quest.kind,
  steps: quest.steps.map(({ id, title, due, time, minutes }) => ({
    id,
    title,
    due,
    time,
    minutes,
  })),
  routine: quest.routine && {
    days: quest.routine.days,
    time: quest.routine.time,
    minutes: quest.routine.minutes,
    until: quest.routine.until,
  },
  due: quest.due,
  remind: quest.remind,
  link: quest.link,
})

/** What was suggested a while ago, without the days that are over by now. */
export function notPast(draft: QuestDraft, today: string): QuestDraft {
  const ahead = (day: string | null) => (day && day >= today ? day : null)
  return {
    ...draft,
    due: ahead(draft.due),
    steps: draft.steps.map((step) => ({
      ...step,
      due: ahead(step.due),
      time: ahead(step.due) && step.time,
    })),
    routine: draft.routine && {
      ...draft.routine,
      until: ahead(draft.routine.until),
    },
  }
}

export const emptyDraft = (kind: QuestDraft["kind"] = "goal"): QuestDraft => ({
  title: "",
  why: "",
  area: "other",
  effort: "medium",
  kind,
  steps: [],
  routine:
    kind === "routine"
      ? { days: [1, 2, 3, 4, 5], time: null, minutes: null, until: null }
      : null,
  due: null,
  remind: true,
  link: null,
})
