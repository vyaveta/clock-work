import "server-only"
import type { AnyBulkWriteOperation } from "mongodb"
import { getMongoDatabase } from "@/lib/mongodb"
import type {
  ActivityDay,
  LearningPlan,
  Lesson,
  Quiz,
  TopicVideo,
  VivaReport,
} from "../types"
import { VIVA } from "../options"
import { LearningError, planNotFound } from "./errors"

/**
 * Where the learning campaign keeps its data, in MongoDB beside the job campaign's: a document per plan, one per
 * topic that has a lesson or a quiz, one per saved video, and one per person per day studied. Every read and write
 * names the owner.
 */

type PlanDoc = Omit<LearningPlan, "id"> & { _id: string; userId: string }
type ContentDoc = {
  _id: string
  userId: string
  planId: string
  topicId: string
  lesson?: Lesson | null
  quiz?: Quiz | null
  /** Reports of the one-on-ones with Pika, oldest first. */
  vivas?: VivaReport[]
}
type ActivityDoc = Omit<ActivityDay, "byPlan"> & {
  _id: string
  userId: string
  byPlan?: Record<string, number>
}
/** `rev` goes up with every save, so two players at once can't undo each other's progress. */
type VideoDoc = TopicVideo & {
  _id: string
  userId: string
  planId: string
  rev: number
}

let indexes: Promise<unknown> | undefined

async function collections() {
  const database = await getMongoDatabase()
  const plans = database.collection<PlanDoc>("learning_plans")
  const content = database.collection<ContentDoc>("learning_content")
  const activity = database.collection<ActivityDoc>("learning_activity")
  const videos = database.collection<VideoDoc>("learning_videos")
  indexes ??= Promise.all([
    plans.createIndex({ userId: 1, updatedAt: -1 }),
    content.createIndex({ planId: 1, userId: 1 }),
    activity.createIndex({ userId: 1, date: 1 }),
    videos.createIndex({ planId: 1, userId: 1 }),
  ]).catch((error) => {
    indexes = undefined
    console.error(
      "Could not index the learning collections",
      error instanceof Error ? error.name : "Error"
    )
  })
  await indexes
  return { plans, content, activity, videos }
}

/** A stored plan without its owner, which never leaves the server. */
function toPlan({ _id, ...doc }: PlanDoc): LearningPlan {
  const plan: LearningPlan & { userId?: string } = { id: _id, ...doc }
  delete plan.userId
  return plan
}

export async function findPlan(userId: string, planId: string) {
  const { plans } = await collections()
  const found = await plans.findOne({ _id: planId, userId })
  return found ? toPlan(found) : null
}

export async function listPlans(userId: string) {
  const { plans } = await collections()
  const found = await plans
    .find({ userId })
    .sort({ updatedAt: -1 })
    .limit(100)
    .toArray()
  return found.map(toPlan)
}

export async function countPlans(userId: string) {
  const { plans } = await collections()
  return plans.countDocuments({ userId })
}

export async function insertPlan(
  userId: string,
  { id, ...plan }: LearningPlan
) {
  const { plans } = await collections()
  await plans.insertOne({ _id: id, userId, ...plan })
}

/**
 * Changes a plan. `change` gets the plan as it is now and returns the new one, or the same object to leave it. Saved
 * only if nobody else saved in between, else it is worked out again on the newer plan.
 */
export async function changePlan(
  userId: string,
  planId: string,
  change: (plan: LearningPlan) => LearningPlan
): Promise<LearningPlan> {
  const { plans } = await collections()
  for (let attempt = 0; attempt < 6; attempt++) {
    const found = await plans.findOne({ _id: planId, userId })
    if (!found) throw planNotFound()
    const current = toPlan(found)
    const next = change(current)
    if (next === current) return current
    const { id, ...fields } = next
    const saved = {
      ...fields,
      version: current.version + 1,
      updatedAt: new Date().toISOString(),
    }
    const result = await plans.replaceOne(
      { _id: id, userId, version: current.version },
      { ...saved, userId }
    )
    if (result.matchedCount) return { ...saved, id }
  }
  throw new LearningError(
    "The plan was being changed somewhere else. Try again.",
    409
  )
}

export async function deletePlan(userId: string, planId: string) {
  const { plans, content, videos } = await collections()
  const result = await plans.deleteOne({ _id: planId, userId })
  if (!result.deletedCount) throw planNotFound()
  await content.deleteMany({ planId, userId })
  await videos.deleteMany({ planId, userId })
}

const videoKey = (planId: string, topicId: string, videoId: string) =>
  `${planId}:${topicId}:${videoId}`

/** A stored video without what only the server needs. */
const toVideo = (doc: VideoDoc): TopicVideo => ({
  topicId: doc.topicId,
  videoId: doc.videoId,
  title: doc.title,
  channel: doc.channel,
  duration: doc.duration,
  position: doc.position,
  watched: doc.watched,
  seconds: doc.seconds,
  completed: doc.completed,
  round: doc.round,
  addedAt: doc.addedAt,
  watchedAt: doc.watchedAt,
})

export async function listVideos(userId: string, planId: string) {
  const { videos } = await collections()
  const found = await videos
    .find({ planId, userId })
    .sort({ addedAt: 1 })
    .limit(1000)
    .toArray()
  return found.map(toVideo)
}

export async function findVideo(
  userId: string,
  planId: string,
  topicId: string,
  videoId: string
) {
  const { videos } = await collections()
  const found = await videos.findOne({
    _id: videoKey(planId, topicId, videoId),
    userId,
  })
  return found ? toVideo(found) : null
}

export async function countVideos(
  userId: string,
  planId: string,
  topicId: string
) {
  const { videos } = await collections()
  return videos.countDocuments({ planId, userId, topicId })
}

/** Adds a video. One that is already there keeps its progress. */
export async function insertVideo(
  userId: string,
  planId: string,
  video: TopicVideo
) {
  const { videos } = await collections()
  await videos.updateOne(
    { _id: videoKey(planId, video.topicId, video.videoId) },
    { $setOnInsert: { ...video, userId, planId, rev: 0 } },
    { upsert: true }
  )
}

/** Changes a video, worked out again if it was saved in between. */
export async function changeVideo(
  userId: string,
  planId: string,
  topicId: string,
  videoId: string,
  change: (video: TopicVideo) => TopicVideo
) {
  const { videos } = await collections()
  const _id = videoKey(planId, topicId, videoId)
  for (let attempt = 0; attempt < 6; attempt++) {
    const found = await videos.findOne({ _id, userId })
    if (!found) throw new LearningError("That video was removed.", 404)
    const before = toVideo(found)
    const after = change(before)
    const result = await videos.replaceOne(
      { _id, userId, rev: found.rev },
      { ...after, userId, planId, rev: found.rev + 1 }
    )
    if (result.matchedCount) return { before, after }
  }
  throw new LearningError(
    "The video was being changed somewhere else. Try again.",
    409
  )
}

export async function removeVideo(
  userId: string,
  planId: string,
  topicId: string,
  videoId: string
) {
  const { videos } = await collections()
  await videos.deleteOne({ _id: videoKey(planId, topicId, videoId), userId })
}

export async function removeTopicVideos(
  userId: string,
  planId: string,
  topicId: string
) {
  const { videos } = await collections()
  await videos.deleteMany({ planId, userId, topicId })
}

const contentId = (planId: string, topicId: string) => `${planId}:${topicId}`

export async function findContent(
  userId: string,
  planId: string,
  topicId: string
) {
  const { content } = await collections()
  const found = await content.findOne({
    _id: contentId(planId, topicId),
    userId,
  })
  return {
    lesson: found?.lesson ?? null,
    quiz: found?.quiz ?? null,
    vivas: found?.vivas ?? [],
  }
}

export async function addVivaReport(
  userId: string,
  planId: string,
  topicId: string,
  report: VivaReport
) {
  const { content } = await collections()
  await content.updateOne(
    { _id: contentId(planId, topicId) },
    {
      $push: { vivas: { $each: [report], $slice: -VIVA.kept } },
      $setOnInsert: { userId, planId, topicId },
    },
    { upsert: true }
  )
}

/** The lessons written for a plan, by topic id. */
export async function findLessons(userId: string, planId: string) {
  const { content } = await collections()
  const found = await content.find({ planId, userId }).toArray()
  return new Map(
    found.flatMap((doc) =>
      doc.lesson ? [[doc.topicId, doc.lesson] as const] : []
    )
  )
}

export async function saveContent(
  userId: string,
  planId: string,
  topicId: string,
  fields: { lesson?: Lesson; quiz?: Quiz | null }
) {
  const { content } = await collections()
  await content.updateOne(
    { _id: contentId(planId, topicId) },
    { $set: fields, $setOnInsert: { userId, planId, topicId } },
    { upsert: true }
  )
}

export async function removeContent(
  userId: string,
  planId: string,
  topicId: string
) {
  const { content } = await collections()
  await content.deleteOne({ _id: contentId(planId, topicId), userId })
}

export type ActivityDelta = {
  minutes?: number
  completed?: number
  reviews?: number
}

export async function addActivity(
  userId: string,
  date: string,
  planId: string,
  delta: ActivityDelta
) {
  const { activity } = await collections()
  const minutes = delta.minutes ?? 0
  const operations: AnyBulkWriteOperation<ActivityDoc>[] = [
    {
      updateOne: {
        filter: { _id: `${userId}:${date}` },
        update: {
          $inc: {
            minutes,
            completed: delta.completed ?? 0,
            reviews: delta.reviews ?? 0,
            ...(minutes ? { [`byPlan.${planId}`]: minutes } : {}),
          },
          $setOnInsert: { userId, date },
        },
        upsert: true,
      },
    },
  ]
  // Undoing a finish must not leave a day with less than nothing.
  if ((delta.completed ?? 0) < 0)
    operations.push({
      updateOne: {
        filter: { _id: `${userId}:${date}`, completed: { $lt: 0 } },
        update: { $set: { completed: 0 } },
      },
    })
  await activity.bulkWrite(operations)
}

export async function listActivity(
  userId: string,
  since: string
): Promise<ActivityDay[]> {
  const { activity } = await collections()
  const found = await activity
    .find({ userId, date: { $gte: since } })
    .sort({ date: 1 })
    .limit(800)
    .toArray()
  return found.map(({ date, minutes, completed, reviews, byPlan }) => ({
    date,
    minutes: minutes ?? 0,
    completed: completed ?? 0,
    reviews: reviews ?? 0,
    byPlan: byPlan ?? {},
  }))
}
