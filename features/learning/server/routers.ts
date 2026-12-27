import { TRPCError } from "@trpc/server"
import z from "zod"
import { YOUTUBE_ID } from "@/features/youtube/config"
import { createTRPCRouter, pageProcedure } from "@/trpc/init"
import { PROVIDER_IDS } from "../ai-providers"
import { addDays, isDay, isPlausibleToday, localDay } from "../lib/dates"
import { ROADMAP_LIMITS } from "../lib/roadmap"
import { PLAN_LIMITS } from "../options"
import { LearningError } from "./errors"
import { disconnectNotion, setAutoSync } from "./notion"
import * as plans from "./service"
import { findContent, listActivity, listVideos, removeVideo } from "./store"
import { addVideo, findVideos, markVideo, youtubeKey } from "./videos"

/** Reading and changing learning plans. The AI and Notion calls, which take longer, are route handlers instead. */

const CODES = {
  404: "NOT_FOUND",
  409: "CONFLICT",
  429: "TOO_MANY_REQUESTS",
} as const

const procedure = pageProcedure("/campaigns/learning").use(async ({ next }) => {
  const result = await next()
  if (!result.ok && result.error.cause instanceof LearningError) {
    const { status, message } = result.error.cause
    throw new TRPCError({
      code: CODES[status as keyof typeof CODES] ?? "BAD_REQUEST",
      message,
    })
  }
  return result
})

const id = z.string().min(1).max(64)
const planInput = z.object({ planId: id })
const topicInput = z.object({ planId: id, topicId: id })
const videoInput = topicInput.extend({
  videoId: z.string().regex(YOUTUBE_ID),
})
/** The person's own day, which the server can't know. */
const today = z
  .string()
  .refine((day) => isPlausibleToday(day), "Check the date on your device.")

export const learningRouter = createTRPCRouter({
  list: procedure.query(({ ctx }) => plans.listOverviews(ctx.auth.user.id)),

  get: procedure
    .input(planInput)
    .query(({ ctx, input }) => plans.getPlan(ctx.auth.user.id, input.planId)),

  /** A year and a bit of study days, for streaks and charts. */
  activity: procedure.query(({ ctx }) =>
    listActivity(ctx.auth.user.id, addDays(localDay(), -400))
  ),

  content: procedure
    .input(topicInput)
    .query(({ ctx, input }) =>
      findContent(ctx.auth.user.id, input.planId, input.topicId)
    ),

  /** Every video saved to the plan's topics, with how far each has been watched. */
  videos: procedure
    .input(planInput)
    .query(({ ctx, input }) => listVideos(ctx.auth.user.id, input.planId)),

  /** Whether videos can be searched for here: the person has saved a YouTube key. */
  youtubeReady: procedure.query(async ({ ctx }) =>
    Boolean(await youtubeKey(ctx.auth.user.id))
  ),

  searchVideos: procedure
    .input(z.object({ query: z.string().trim().min(2).max(150) }))
    .query(({ ctx, input }) => findVideos(ctx.auth.user.id, input.query)),

  addVideo: procedure
    .input(
      topicInput.extend({
        link: z.string().trim().min(1, "Paste a link.").max(300),
        duration: z.number().int().min(0).max(86_400).optional(),
      })
    )
    .mutation(({ ctx, input }) =>
      addVideo(
        ctx.auth.user.id,
        input.planId,
        input.topicId,
        input.link,
        input.duration
      )
    ),

  markVideo: procedure
    .input(videoInput.extend({ completed: z.boolean() }))
    .mutation(({ ctx, input }) =>
      markVideo(
        ctx.auth.user.id,
        input.planId,
        input.topicId,
        input.videoId,
        input.completed
      )
    ),

  removeVideo: procedure.input(videoInput).mutation(async ({ ctx, input }) => {
    await removeVideo(
      ctx.auth.user.id,
      input.planId,
      input.topicId,
      input.videoId
    )
    return { videoId: input.videoId }
  }),

  setStatus: procedure
    .input(
      topicInput.extend({ status: z.enum(["todo", "learning", "done"]), today })
    )
    .mutation(({ ctx, input }) =>
      plans.setStatus(
        ctx.auth.user.id,
        input.planId,
        input.topicId,
        input.status,
        input.today
      )
    ),

  review: procedure
    .input(topicInput.extend({ remembered: z.boolean(), today }))
    .mutation(({ ctx, input }) =>
      plans.reviewTopic(
        ctx.auth.user.id,
        input.planId,
        input.topicId,
        input.remembered,
        input.today
      )
    ),

  recordQuiz: procedure
    .input(
      topicInput.extend({ score: z.number().int().min(0).max(100), today })
    )
    .mutation(({ ctx, input }) =>
      plans.recordQuiz(
        ctx.auth.user.id,
        input.planId,
        input.topicId,
        input.score,
        input.today
      )
    ),

  saveNotes: procedure
    .input(topicInput.extend({ notes: z.string().max(PLAN_LIMITS.notes) }))
    .mutation(({ ctx, input }) =>
      plans.saveNotes(
        ctx.auth.user.id,
        input.planId,
        input.topicId,
        input.notes
      )
    ),

  logTime: procedure
    .input(
      topicInput.extend({
        minutes: z.number().int().min(1).max(PLAN_LIMITS.logMinutes),
        today,
      })
    )
    .mutation(({ ctx, input }) =>
      plans.logTime(
        ctx.auth.user.id,
        input.planId,
        input.topicId,
        input.minutes,
        input.today
      )
    ),

  updateTargets: procedure
    .input(
      planInput.extend({
        weeklyHours: z
          .number()
          .min(PLAN_LIMITS.minHours)
          .max(PLAN_LIMITS.maxHours),
        date: z.string().refine(isDay, "Choose a real date.").nullable(),
        today,
      })
    )
    .mutation(({ ctx, input }) =>
      plans.updateTargets(
        ctx.auth.user.id,
        input.planId,
        { weeklyHours: input.weeklyHours, date: input.date },
        input.today
      )
    ),

  updateAi: procedure
    .input(
      planInput.extend({
        ai: z.object({
          provider: z.enum(PROVIDER_IDS),
          model: z.string().min(1).max(160),
          credentialId: id.nullable(),
        }),
      })
    )
    .mutation(({ ctx, input }) =>
      plans.updateAi(ctx.auth.user.id, input.planId, input.ai)
    ),

  rename: procedure
    .input(
      planInput.extend({
        title: z
          .string()
          .trim()
          .min(1, "Give the plan a name.")
          .max(ROADMAP_LIMITS.title),
      })
    )
    .mutation(({ ctx, input }) =>
      plans.renamePlan(ctx.auth.user.id, input.planId, input.title)
    ),

  addTopic: procedure
    .input(
      planInput.extend({
        moduleId: id,
        title: z
          .string()
          .trim()
          .min(1, "Name the topic.")
          .max(ROADMAP_LIMITS.title),
        minutes: z.number().int().min(5).max(600),
      })
    )
    .mutation(({ ctx, input }) =>
      plans.addTopic(
        ctx.auth.user.id,
        input.planId,
        input.moduleId,
        input.title,
        input.minutes
      )
    ),

  removeTopic: procedure
    .input(topicInput)
    .mutation(({ ctx, input }) =>
      plans.removeTopic(ctx.auth.user.id, input.planId, input.topicId)
    ),

  setAutoSync: procedure
    .input(planInput.extend({ autoSync: z.boolean() }))
    .mutation(({ ctx, input }) =>
      setAutoSync(ctx.auth.user.id, input.planId, input.autoSync)
    ),

  disconnectNotion: procedure
    .input(planInput)
    .mutation(({ ctx, input }) =>
      disconnectNotion(ctx.auth.user.id, input.planId)
    ),

  delete: procedure.input(planInput).mutation(async ({ ctx, input }) => {
    await plans.removePlan(ctx.auth.user.id, input.planId)
    return { id: input.planId }
  }),
})
