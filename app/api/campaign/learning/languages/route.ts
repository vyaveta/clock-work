import { after } from "next/server"
import z from "zod"
import {
  addLanguage,
  addTime,
  addWord,
  changeSettings,
  extras,
  findWords,
  grade,
  practice,
  practised,
  prepare,
  readText,
  removeLanguage,
  removeWord,
  study,
} from "@/features/languages/server/service"
import { isPlausibleToday } from "@/features/learning/lib/dates"
import { learningRoute } from "@/features/learning/server/route"

// New words of most languages are looked up in a dictionary that takes its time.
export const maxDuration = 60

const language = z.string().min(1).max(20)
const text = z.string().trim().min(1).max(60)
const level = z.string().min(1).max(20)
const perDay = z.int().min(1).max(50)
const minutes = z.int().min(0).max(60)
/** The person's own day, which the server can't know. */
const today = z
  .string()
  .refine((day) => isPlausibleToday(day), "Check the date on your device.")

const request = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), language, level, perDay, today }),
  z.object({
    action: z.literal("settings"),
    language,
    settings: z.object({
      level: level.optional(),
      perDay: perDay.optional(),
      autoplay: z.boolean().optional(),
      slow: z.boolean().optional(),
      readings: z.boolean().optional(),
    }),
  }),
  z.object({ action: z.literal("remove"), language }),
  z.object({
    action: z.literal("study"),
    language,
    today,
    more: z.int().min(0).max(20).default(0),
  }),
  z.object({ action: z.literal("prepare"), language }),
  z.object({
    action: z.literal("extras"),
    language,
    words: z.array(text).min(1).max(50),
    only: z.enum(["sentences", "recordings"]).optional(),
  }),
  z.object({
    action: z.literal("grade"),
    language,
    text,
    answer: z.enum(["knew", "missed", "already"]),
    today,
    minutes: minutes.default(0),
  }),
  z.object({
    action: z.literal("time"),
    language,
    today,
    minutes: minutes.min(1),
  }),
  z.object({ action: z.literal("practice"), language }),
  z.object({
    action: z.literal("practised"),
    language,
    today,
    minutes,
    missed: z.array(text).max(40),
  }),
  z.object({
    action: z.literal("find"),
    language,
    query: z.string().trim().min(1, "Type a word.").max(60),
    written: z.boolean().default(false),
  }),
  z.object({
    action: z.literal("addWord"),
    language,
    text,
    meaning: z.string().trim().max(120).default(""),
  }),
  z.object({ action: z.literal("removeWord"), language, text }),
  z.object({
    action: z.literal("read"),
    language,
    text: z.string().trim().min(1).max(500),
  }),
])

/** Everything about learning languages but the conversations. Quick reads are in features/languages/server/routers.ts. */
export const POST = learningRoute(request, async (userId, input) => {
  switch (input.action) {
    case "add":
      await addLanguage(userId, input)
      return { added: true }
    case "settings":
      await changeSettings(userId, input.language, input.settings)
      return { saved: true }
    case "remove":
      await removeLanguage(userId, input.language)
      return { removed: true }
    case "study":
      return study(userId, input)
    case "prepare":
      after(() =>
        prepare(userId, input.language).catch((error) =>
          // They are looked up when they are needed instead.
          console.warn(
            "Could not prepare the next words",
            error instanceof Error ? error.message : "Error"
          )
        )
      )
      return { started: true }
    case "extras":
      return { extras: await extras(userId, input) }
    case "grade":
      return { card: await grade(userId, input) }
    case "time":
      await addTime(userId, input)
      return { saved: true }
    case "practice":
      return practice(userId, input)
    case "practised":
      await practised(userId, input)
      return { saved: true }
    case "find":
      return findWords(userId, input)
    case "addWord":
      return { word: await addWord(userId, input) }
    case "removeWord":
      await removeWord(userId, input.language, input.text)
      return { removed: true }
    case "read":
      return { pieces: await readText(input) }
  }
})
