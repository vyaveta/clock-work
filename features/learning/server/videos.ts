import "server-only"
import { getCredentialValue } from "@/features/credentials/server/get-credential-value"
import { parseVideoId } from "@/features/youtube/config"
import {
  YoutubeError,
  searchVideos,
  videoInfo,
} from "@/features/youtube/server/api"
import prisma from "@/lib/db"
import { addRanges, isWatched } from "../lib/video"
import type { TopicVideo, WatchReport } from "../types"
import { LearningError, topicNotFound } from "./errors"
import { getPlan, logTime } from "./service"
import { changeVideo, countVideos, findVideo, insertVideo } from "./store"

/** The YouTube videos saved to topics: adding, finding and keeping track of what has been watched. */

const PER_TOPIC = 20

const now = () => new Date().toISOString()

const asLearningError = (error: unknown) =>
  error instanceof YoutubeError
    ? new LearningError(error.message, error.definitive ? 400 : 502)
    : error

export async function addVideo(
  userId: string,
  planId: string,
  topicId: string,
  link: string,
  duration = 0
): Promise<TopicVideo> {
  const videoId = parseVideoId(link)
  if (!videoId)
    throw new LearningError(
      "Paste the link of a YouTube video, like https://youtu.be/…"
    )
  const plan = await getPlan(userId, planId)
  if (!plan.topics.some((topic) => topic.id === topicId)) throw topicNotFound()
  const saved = await findVideo(userId, planId, topicId, videoId)
  if (saved) return saved
  if ((await countVideos(userId, planId, topicId)) >= PER_TOPIC)
    throw new LearningError(
      `A topic holds up to ${PER_TOPIC} videos. Remove one first.`
    )

  const info = await videoInfo(videoId).catch((error) => {
    throw asLearningError(error)
  })
  const video: TopicVideo = {
    topicId,
    videoId,
    ...info,
    duration,
    position: 0,
    watched: [],
    seconds: 0,
    completed: false,
    round: 0,
    addedAt: now(),
    watchedAt: null,
  }
  await insertVideo(userId, planId, video)
  return video
}

export async function saveWatch(userId: string, report: WatchReport) {
  const { planId, topicId, videoId } = report
  const at = now()
  const { before, after } = await changeVideo(
    userId,
    planId,
    topicId,
    videoId,
    (video) => {
      // The video was started over since this player opened.
      if (report.round !== video.round) return video
      const duration = report.duration || video.duration
      const watched = addRanges(video.watched, report.ranges, duration)
      return {
        ...video,
        duration,
        watched,
        position: duration
          ? Math.min(report.position, duration)
          : report.position,
        seconds: video.seconds + report.seconds,
        completed: video.completed || isWatched(watched, duration),
        watchedAt: at,
      }
    }
  )
  // Study time is kept in whole minutes: one is added each time another has been filled.
  const minutes =
    Math.floor(after.seconds / 60) - Math.floor(before.seconds / 60)
  const changed =
    minutes > 0
      ? await logTime(userId, planId, topicId, minutes, report.today)
      : null
  return { video: after, plan: changed }
}

/** Says a video has been watched, or starts it over as if it never was. */
export async function markVideo(
  userId: string,
  planId: string,
  topicId: string,
  videoId: string,
  completed: boolean
) {
  const { after } = await changeVideo(
    userId,
    planId,
    topicId,
    videoId,
    (video) =>
      completed
        ? { ...video, completed }
        : {
            ...video,
            completed,
            watched: [],
            position: 0,
            round: video.round + 1,
          }
  )
  return after
}

/** The person's newest saved YouTube key, or null. */
export async function youtubeKey(userId: string) {
  let found: { id: string } | null
  try {
    found = await prisma.credential.findFirst({
      where: { userId, type: "YOUTUBE" },
      orderBy: { updatedAt: "desc" },
      select: { id: true },
    })
  } catch (error) {
    // Until the migration that adds the YouTube type has been applied, asking for it fails.
    if (/YOUTUBE|enum/.test(String(error))) return null
    throw error
  }
  return found ? getCredentialValue(found.id, userId, "YOUTUBE") : null
}

export async function findVideos(userId: string, query: string) {
  const key = await youtubeKey(userId)
  if (!key)
    throw new LearningError(
      "Save a YouTube API key on Credentials to search here."
    )
  try {
    return await searchVideos(key, query)
  } catch (error) {
    throw asLearningError(error)
  }
}
