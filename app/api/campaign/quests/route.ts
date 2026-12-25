import z from "zod"
import { isTimeZone } from "@/features/executions/components/google-calendar/time"
import { isPlausibleToday } from "@/features/learning/lib/dates"
import { learningRoute } from "@/features/learning/server/route"
import { dayShape, draftShape, timeShape } from "@/features/quests/lib/draft"
import { LIMITS } from "@/features/quests/options"
import * as quests from "@/features/quests/server/service"

// A database on a free plan can take a few seconds to wake up, and the calendar takes a call for each step.
export const maxDuration = 60

const today = z
  .string()
  .refine(isPlausibleToday, "Check the date and time of your device.")
const id = z.string().min(1).max(60)
const zone = z.string().max(60).refine(isTimeZone, "That is not a time zone.")

const request = z.discriminatedUnion("action", [
  z.object({ action: z.literal("board"), today, zone }),
  z.object({
    action: z.literal("create"),
    today,
    drafts: z.array(draftShape).min(1).max(LIMITS.atOnce),
    from: z
      .object({
        message: z.int().positive(),
        taken: z.array(z.string().max(20)).max(30),
      })
      .optional(),
  }),
  z.object({ action: z.literal("update"), today, id, draft: draftShape }),
  z.object({
    action: z.literal("tick"),
    today,
    id,
    item: z.string().min(1).max(60),
    done: z.boolean(),
  }),
  z.object({
    action: z.literal("move"),
    moves: z
      .array(
        z.object({
          quest: id,
          step: id,
          due: dayShape.nullable(),
          time: timeShape.nullable(),
        })
      )
      .min(1)
      .max(200),
  }),
  z.object({ action: z.literal("pause"), id, paused: z.boolean() }),
  z.object({ action: z.literal("remove"), id }),
  z.object({
    action: z.literal("about"),
    about: z.string().trim().max(LIMITS.about),
  }),
  z.object({ action: z.literal("calendar"), id, on: z.boolean(), zone }),
  z.object({
    action: z.literal("take"),
    today,
    message: z.int().positive(),
    items: z.array(z.string().max(20)).min(1).max(30),
  }),
  z.object({
    action: z.literal("database"),
    id: z.string().min(1).max(100),
    bring: z.boolean(),
  }),
  z.object({ action: z.literal("talk") }),
  z.object({ action: z.literal("clear-talk") }),
])

/** Everything about someone's quests, which are in their own database. */
export const POST = learningRoute(request, async (userId, input) => {
  switch (input.action) {
    case "board":
      return quests.openBoard(userId, input)
    case "create":
      return quests.createQuests(userId, input)
    case "update":
      return quests.updateQuest(userId, input)
    case "tick":
      return quests.tickItem(userId, input)
    case "move":
      return quests.moveSteps(userId, input)
    case "pause":
      return quests.pauseQuest(userId, input)
    case "remove":
      return quests.removeQuest(userId, input)
    case "about":
      return quests.saveAbout(userId, input)
    case "calendar":
      return quests.setCalendar(userId, input)
    case "take":
      return quests.takeOffer(userId, input)
    case "database":
      return quests.changeDatabase(userId, input)
    case "talk":
      return quests.openTalk(userId)
    case "clear-talk":
      return quests.clearTalk(userId)
  }
})
