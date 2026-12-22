import "server-only"
import { after } from "next/server"
import { getCredentialValue } from "@/features/credentials/server/get-credential-value"
import {
  NotionError,
  createNotionClient,
} from "@/features/executions/components/notion/client"
import { parseNotionId } from "@/features/executions/components/notion/config"
import { applySync } from "../lib/sync"
import type { LearningPlan } from "../types"
import { LearningError, planNotFound } from "./errors"
import {
  createLearningDatabase,
  pushTopic,
  syncPlan,
  trashRow,
  type PushField,
} from "./notion-sync"
import { addActivity, changePlan, findLessons, findPlan } from "./store"

/** Rows written per sync request: Notion takes about three requests a second, so this fits well inside one. */
const SYNC_BATCH = 20

async function clientFor(userId: string, credentialId: string) {
  const token = await getCredentialValue(credentialId, userId, "NOTION")
  if (!token)
    throw new LearningError(
      "The Notion credential was deleted. Disconnect, then connect again with another."
    )
  return createNotionClient(token)
}

/** Notion's refusals are written for the person already. */
const toLearningError = (error: unknown) =>
  error instanceof NotionError
    ? new LearningError(
        error.message,
        error.kind === "rate_limited" ? 429 : 400
      )
    : error

/** Makes the plan's database inside the page the person linked to. Its rows are written by the first sync. */
export async function connectNotion(
  userId: string,
  planId: string,
  credentialId: string,
  pageLink: string
) {
  const pageId = parseNotionId(pageLink.trim(), "page")
  if (!pageId)
    throw new LearningError(
      "That is not a Notion page. Open the page in Notion, choose ••• → Copy link, and paste it here."
    )
  const plan = await findPlan(userId, planId)
  if (!plan) throw planNotFound()
  if (plan.notion)
    throw new LearningError(
      "This plan is already connected to Notion. Disconnect it first."
    )

  const notion = await clientFor(userId, credentialId)
  let database: Awaited<ReturnType<typeof createLearningDatabase>>
  try {
    database = await createLearningDatabase(notion, plan, pageId)
  } catch (error) {
    throw toLearningError(error)
  }
  return changePlan(userId, planId, (current) => ({
    ...current,
    notion: { credentialId, ...database, autoSync: true, lastSyncedAt: null },
    topics: current.topics.map((topic) => ({ ...topic, notion: null })),
  }))
}

export async function syncNotion(
  userId: string,
  planId: string,
  today: string
) {
  const plan = await findPlan(userId, planId)
  if (!plan) throw planNotFound()
  if (!plan.notion)
    throw new LearningError("Connect this plan to Notion first.")
  const notion = await clientFor(userId, plan.notion.credentialId)
  const lessons = await findLessons(userId, planId)

  let result: Awaited<ReturnType<typeof syncPlan>>
  try {
    result = await syncPlan(notion, plan, lessons, { limit: SYNC_BATCH })
  } catch (error) {
    throw toLearningError(error)
  }

  const now = new Date().toISOString()
  const databaseId = plan.notion.databaseId
  let completed = 0
  let imported = 0
  const saved = await changePlan(userId, planId, (current) => {
    // Disconnected or reconnected while syncing: what was found belongs to another database.
    if (current.notion?.databaseId !== databaseId) return current
    const applied = applySync(current, result, today, now)
    completed = applied.completed
    imported = applied.imported
    return { ...applied.plan, notion: { ...current.notion, lastSyncedAt: now } }
  })
  if (completed) await addActivity(userId, today, planId, { completed })

  return {
    plan: saved,
    created: result.created,
    pushed: result.pushed,
    pulled: result.pulled,
    imported,
    remaining: result.remaining,
    warnings: result.warnings,
  }
}

export const disconnectNotion = (userId: string, planId: string) =>
  changePlan(userId, planId, (plan) => ({
    ...plan,
    notion: null,
    topics: plan.topics.map((topic) => ({ ...topic, notion: null })),
  }))

export const setAutoSync = (
  userId: string,
  planId: string,
  autoSync: boolean
) =>
  changePlan(userId, planId, (plan) =>
    plan.notion ? { ...plan, notion: { ...plan.notion, autoSync } } : plan
  )

/** Runs once the answer has been sent, so nobody waits for Notion. The next sync puts right whatever fails here. */
function later(task: () => Promise<unknown>) {
  after(async () => {
    try {
      await task()
    } catch (error) {
      console.error(
        "Learning: could not update Notion",
        error instanceof Error ? error.message : "Error"
      )
    }
  })
}

/** Sends a change made in the app to the topic's row, if the plan keeps Notion in step. */
export function pushLater(
  userId: string,
  plan: LearningPlan,
  topicId: string,
  fields: PushField[]
) {
  const connection = plan.notion
  const topic = plan.topics.find((item) => item.id === topicId)
  if (!connection?.autoSync || !topic?.notion || !fields.length) return
  later(async () => {
    const link = await pushTopic(
      await clientFor(userId, connection.credentialId),
      connection,
      topic,
      fields
    )
    await changePlan(userId, plan.id, (current) => ({
      ...current,
      topics: current.topics.map((item) =>
        item.id === topicId && item.notion?.pageId === link.pageId
          ? { ...item, notion: link }
          : item
      ),
    }))
  })
}

export function trashLater(userId: string, plan: LearningPlan, pageId: string) {
  const connection = plan.notion
  if (!connection?.autoSync) return
  later(async () =>
    trashRow(await clientFor(userId, connection.credentialId), pageId)
  )
}
