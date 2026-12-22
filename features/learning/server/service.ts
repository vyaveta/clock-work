import "server-only"
import { createId } from "@paralleldrive/cuid2"
import type { ModelMessage } from "ai"
import { LEARNING_AI } from "../ai-providers"
import {
  shuffleOptions,
  toExplainReview,
  toLesson,
  toQuiz,
} from "../lib/content"
import { addDays } from "../lib/dates"
import {
  ROADMAP_LIMITS,
  addPartsBefore,
  addTopicTo,
  buildRoadmap,
  removeTopicFrom,
} from "../lib/roadmap"
import {
  PASS_SCORE,
  applyStatus,
  nextReview,
  planSchedule,
} from "../lib/schedule"
import { DEPTHS, PLAN_LIMITS } from "../options"
import type {
  AiSettings,
  ChatTurn,
  Depth,
  LearningPlan,
  Level,
  Targets,
  Topic,
  TopicStatus,
} from "../types"
import { askForObject, askForText, resolveAi } from "./ai"
import { LearningError, planNotFound, topicNotFound } from "./errors"
import { pushLater, trashLater } from "./notion"
import type { PushField } from "./notion-sync"
import {
  TEACHER,
  breakdownPrompt,
  breakdownSchema,
  explainPrompt,
  explainSchema,
  lessonPrompt,
  lessonSchema,
  quizPrompt,
  quizSchema,
  roadmapPrompt,
  roadmapSchema,
  tutorSystem,
} from "./prompts"
import {
  addActivity,
  changePlan,
  countPlans,
  deletePlan,
  findContent,
  findPlan,
  insertPlan,
  listPlans,
  removeContent,
  removeTopicVideos,
  saveContent,
} from "./store"

/** Everything the learning campaign does to a person's plans. Every function takes the owner's id and checks it. */

const now = () => new Date().toISOString()

export type NewPlan = {
  subject: string
  goal: string
  known: string
  level: Level
  depth: Depth
  weeklyHours: number
  targetDate: string | null
  ai: AiSettings
  today: string
}

export async function createPlan(
  userId: string,
  input: NewPlan
): Promise<LearningPlan> {
  if ((await countPlans(userId)) >= PLAN_LIMITS.plans)
    throw new LearningError(
      `You can keep up to ${PLAN_LIMITS.plans} plans. Delete one first.`
    )
  const ai = await resolveAi(userId, input.ai)
  // A service that writes short answers gets a smaller roadmap rather than a cut-off one.
  const maxTopics = LEARNING_AI[input.ai.provider].maxOutput < 5000 ? 32 : 60
  const topics = Math.min(DEPTHS[input.depth].topics, maxTopics)
  const draft = await askForObject(ai, {
    system: TEACHER,
    prompt: roadmapPrompt({ ...input, maxTopics }),
    schema: roadmapSchema,
    maxOutputTokens: 1500 + 130 * topics,
  })

  const created = now()
  const roadmap = buildRoadmap(draft, created)
  if (!roadmap.topics.length)
    throw new LearningError(
      "The AI returned an empty roadmap. Try again, or choose another model.",
      502
    )
  const plan: LearningPlan = {
    id: createId(),
    subject: input.subject,
    title: roadmap.title || input.subject.slice(0, ROADMAP_LIMITS.title),
    summary: roadmap.summary,
    goal: input.goal,
    known: input.known,
    level: input.level,
    depth: input.depth,
    modules: roadmap.modules,
    topics: roadmap.topics,
    targets: { weeklyHours: input.weeklyHours, date: input.targetDate },
    schedule: {},
    startedOn: input.today,
    ai: input.ai,
    notion: null,
    createdAt: created,
    updatedAt: created,
    version: 1,
  }
  plan.schedule = planSchedule(plan, input.today)
  await insertPlan(userId, plan)
  return plan
}

/** Every plan without its long text, for the cards: the browser sums them up against its own day. */
export const listOverviews = async (userId: string): Promise<LearningPlan[]> =>
  (await listPlans(userId)).map((plan) => ({
    ...plan,
    topics: plan.topics.map((topic) => ({
      ...topic,
      summary: "",
      notes: "",
      notion: null,
    })),
  }))

export async function getPlan(userId: string, planId: string) {
  const plan = await findPlan(userId, planId)
  if (!plan) throw planNotFound()
  return plan
}

async function getTopic(userId: string, planId: string, topicId: string) {
  const plan = await getPlan(userId, planId)
  const topic = plan.topics.find((item) => item.id === topicId)
  if (!topic) throw topicNotFound()
  return { plan, topic }
}

/** Changes one topic, and says what it was and became. */
async function changeTopic(
  userId: string,
  planId: string,
  topicId: string,
  change: (topic: Topic) => Topic
) {
  let before: Topic | undefined
  let after: Topic | undefined
  const plan = await changePlan(userId, planId, (current) => {
    const topic = current.topics.find((item) => item.id === topicId)
    if (!topic) throw topicNotFound()
    const next = change(topic)
    before = topic
    after = next
    if (next === topic) return current
    return {
      ...current,
      topics: current.topics.map((item) => (item.id === topicId ? next : item)),
    }
  })
  return { plan, before: before!, after: after! }
}

/** Starting anything on a topic moves it from "to learn" to "learning". */
const started = (topic: Topic, today: string, at: string) =>
  topic.status === "todo" ? applyStatus(topic, "learning", today, at) : topic

export async function setStatus(
  userId: string,
  planId: string,
  topicId: string,
  status: TopicStatus,
  today: string
) {
  const at = now()
  const { plan, before, after } = await changeTopic(
    userId,
    planId,
    topicId,
    (topic) => applyStatus(topic, status, today, at)
  )
  if (before !== after) {
    if (status === "done")
      await addActivity(userId, today, planId, { completed: 1 })
    // Finished and taken back the same day: it no longer counts.
    else if (
      before.review &&
      !before.review.last &&
      before.review.due === addDays(today, 1)
    )
      await addActivity(userId, today, planId, { completed: -1 })
    pushLater(userId, plan, topicId, ["status", "review"])
  }
  return plan
}

export async function reviewTopic(
  userId: string,
  planId: string,
  topicId: string,
  remembered: boolean,
  today: string
) {
  const { plan, before, after } = await changeTopic(
    userId,
    planId,
    topicId,
    (topic) => {
      if (topic.status !== "done" || !topic.review)
        throw new LearningError("Only a finished topic is reviewed.")
      // A second press on the same day changes nothing.
      if (topic.review.last === today) return topic
      return { ...topic, review: nextReview(topic.review, remembered, today) }
    }
  )
  if (before !== after) {
    await addActivity(userId, today, planId, { reviews: 1 })
    pushLater(userId, plan, topicId, ["review"])
  }
  return plan
}

export async function recordQuiz(
  userId: string,
  planId: string,
  topicId: string,
  score: number,
  today: string
) {
  const at = now()
  const { plan, before, after } = await changeTopic(
    userId,
    planId,
    topicId,
    (topic) => {
      const quiz = {
        best: Math.max(score, topic.quiz?.best ?? 0),
        attempts: (topic.quiz?.attempts ?? 0) + 1,
        at,
      }
      // A quiz on a topic that is due counts as its review.
      const due =
        topic.status === "done" &&
        topic.review &&
        topic.review.due <= today &&
        topic.review.last !== today
      return {
        ...started(topic, today, at),
        quiz,
        ...(due
          ? { review: nextReview(topic.review!, score >= PASS_SCORE, today) }
          : {}),
      }
    }
  )
  await addActivity(userId, today, planId, { reviews: 1 })
  const fields: PushField[] = []
  if (before.status !== after.status) fields.push("status")
  if (before.review?.due !== after.review?.due) fields.push("review")
  pushLater(userId, plan, topicId, fields)
  return plan
}

export async function saveNotes(
  userId: string,
  planId: string,
  topicId: string,
  notes: string
) {
  const text = notes.slice(0, ROADMAP_LIMITS.notes)
  const { plan, before, after } = await changeTopic(
    userId,
    planId,
    topicId,
    (topic) =>
      topic.notes === text ? topic : { ...topic, notes: text, updatedAt: now() }
  )
  if (before !== after) pushLater(userId, plan, topicId, ["notes"])
  return plan
}

export async function logTime(
  userId: string,
  planId: string,
  topicId: string,
  minutes: number,
  today: string
) {
  const at = now()
  const { plan, before, after } = await changeTopic(
    userId,
    planId,
    topicId,
    (topic) => ({
      ...started(topic, today, at),
      studied: topic.studied + minutes,
    })
  )
  await addActivity(userId, today, planId, { minutes })
  pushLater(
    userId,
    plan,
    topicId,
    before.status === after.status ? ["studied"] : ["studied", "status"]
  )
  return plan
}

/** New targets also set new dates for the modules, spread from today. */
export const updateTargets = (
  userId: string,
  planId: string,
  targets: Targets,
  today: string
) =>
  changePlan(userId, planId, (plan) => {
    const next = { ...plan, targets }
    return { ...next, schedule: planSchedule(next, today) }
  })

export async function updateAi(userId: string, planId: string, ai: AiSettings) {
  // Checks the key is the person's own before it is saved with the plan.
  await resolveAi(userId, ai)
  return changePlan(userId, planId, (plan) => ({ ...plan, ai }))
}

export const renamePlan = (userId: string, planId: string, title: string) =>
  changePlan(userId, planId, (plan) => ({ ...plan, title }))

export const addTopic = (
  userId: string,
  planId: string,
  moduleId: string,
  title: string,
  minutes: number
) =>
  changePlan(userId, planId, (plan) => {
    const added = addTopicTo(plan, moduleId, { title, minutes }, now())
    if (!added)
      throw new LearningError(
        `A plan can hold up to ${ROADMAP_LIMITS.topics} topics.`
      )
    return added.plan
  })

export async function removeTopic(
  userId: string,
  planId: string,
  topicId: string
) {
  let pageId: string | undefined
  const plan = await changePlan(userId, planId, (current) => {
    const topic = current.topics.find((item) => item.id === topicId)
    if (!topic) throw topicNotFound()
    // An empty plan would have nowhere to add a topic again.
    if (current.topics.length === 1)
      throw new LearningError(
        "This is the plan's last topic. Delete the plan instead."
      )
    pageId = topic.notion?.pageId
    return removeTopicFrom(current, topicId)
  })
  await removeContent(userId, planId, topicId)
  await removeTopicVideos(userId, planId, topicId)
  if (pageId) trashLater(userId, plan, pageId)
  return plan
}

export const removePlan = (userId: string, planId: string) =>
  deletePlan(userId, planId)

export async function breakDown(
  userId: string,
  planId: string,
  topicId: string
) {
  const { plan, topic } = await getTopic(userId, planId, topicId)
  if (topic.status === "done")
    throw new LearningError("You already finished this topic.")
  const ai = await resolveAi(userId, plan.ai)
  const { parts } = await askForObject(ai, {
    system: TEACHER,
    prompt: breakdownPrompt(plan, topic),
    schema: breakdownSchema,
    maxOutputTokens: 2000,
  })
  let added = false
  const changed = await changePlan(userId, planId, (current) => {
    const next = addPartsBefore(current, topicId, parts.slice(0, 6), now())
    added = next !== current
    return next
  })
  if (!added)
    throw new LearningError(
      "The AI did not suggest any smaller topics. Try again.",
      502
    )
  return changed
}

export async function lessonFor(
  userId: string,
  planId: string,
  topicId: string,
  today: string,
  regenerate: boolean
) {
  const { plan, topic } = await getTopic(userId, planId, topicId)
  const saved = await findContent(userId, planId, topicId)
  if (saved.lesson && !regenerate) return { plan, lesson: saved.lesson }

  const ai = await resolveAi(userId, plan.ai)
  const answer = await askForObject(ai, {
    system: TEACHER,
    prompt: lessonPrompt(plan, topic),
    schema: lessonSchema,
    maxOutputTokens: 4000,
  })
  const at = now()
  const lesson = toLesson(answer, plan.ai.model, at)
  if (!lesson)
    throw new LearningError(
      "The AI returned an empty lesson. Try again, or choose another model.",
      502
    )
  await saveContent(userId, planId, topicId, { lesson })
  const changed = await changeTopic(userId, planId, topicId, (current) => ({
    ...started(current, today, at),
    hasLesson: true,
  }))
  if (changed.before.status !== changed.after.status)
    pushLater(userId, changed.plan, topicId, ["status"])
  return { plan: changed.plan, lesson }
}

export async function quizFor(
  userId: string,
  planId: string,
  topicId: string,
  fresh: boolean
) {
  const { plan, topic } = await getTopic(userId, planId, topicId)
  const saved = await findContent(userId, planId, topicId)
  if (saved.quiz && !fresh) return saved.quiz

  const ai = await resolveAi(userId, plan.ai)
  const answer = await askForObject(ai, {
    system: TEACHER,
    prompt: quizPrompt(plan, topic, saved.lesson?.keyPoints ?? []),
    schema: quizSchema,
    maxOutputTokens: 2500,
  })
  const quiz = toQuiz(answer, now())
  if (!quiz)
    throw new LearningError(
      "The AI's quiz could not be used. Try again, or choose another model.",
      502
    )
  const shuffled = shuffleOptions(quiz)
  await saveContent(userId, planId, topicId, { quiz: shuffled })
  return shuffled
}

export async function explainTopic(
  userId: string,
  planId: string,
  topicId: string,
  explanation: string,
  today: string
) {
  const { plan, topic } = await getTopic(userId, planId, topicId)
  const ai = await resolveAi(userId, plan.ai)
  const answer = await askForObject(ai, {
    system: TEACHER,
    prompt: explainPrompt(plan, topic, explanation),
    schema: explainSchema,
    maxOutputTokens: 2000,
  })
  const at = now()
  const changed = await changeTopic(userId, planId, topicId, (current) =>
    started(current, today, at)
  )
  await addActivity(userId, today, planId, { reviews: 1 })
  if (changed.before.status !== changed.after.status)
    pushLater(userId, changed.plan, topicId, ["status"])
  return { plan: changed.plan, review: toExplainReview(answer) }
}

export async function askTutor(
  userId: string,
  planId: string,
  topicId: string,
  question: string,
  history: ChatTurn[]
) {
  const { plan, topic } = await getTopic(userId, planId, topicId)
  const ai = await resolveAi(userId, plan.ai)
  const recent = history.slice(-6)
  // A conversation sent to a model starts with the person.
  while (recent[0]?.role === "tutor") recent.shift()
  const messages: ModelMessage[] = [
    ...recent.map((turn) => ({
      role: turn.role === "you" ? ("user" as const) : ("assistant" as const),
      content: turn.text,
    })),
    { role: "user", content: question },
  ]
  return askForText(ai, {
    system: tutorSystem(plan, topic),
    messages,
    maxOutputTokens: 1500,
  })
}
