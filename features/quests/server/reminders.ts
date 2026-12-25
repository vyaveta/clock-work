import "server-only"
import { dateOf } from "@/features/executions/components/google-calendar/time"
import { LearningError } from "@/features/learning/server/errors"
import { notifyQuests } from "@/features/notifications/server/service"
import { inngest } from "@/inngest/client"
import { isBanned } from "@/lib/account-policy"
import { streakOf } from "../lib/game"
import {
  nextLook,
  reminderKey,
  remindersBetween,
  reminderText,
  TOO_LATE_MS,
  type ReminderTimes,
} from "../lib/reminders"
import { QUESTS_PAGE } from "../options"
import type { Board, Quest } from "../types"
import { reminderDevices } from "./devices"
import {
  atHome,
  findHome,
  homes,
  NOT_CONNECTED,
  settingsOf,
  type HomeDoc,
} from "./home"
import * as library from "./library"

/**
 * Reminders come from a chain of delayed events, one at a time for each person: an event looks at their quests, sends
 * what is due, and asks for the next one when something is due again. So nobody's database is opened, or kept awake,
 * for nothing. `slot` in their document is the time of the one event that counts.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
/** An event that is later than this never came, for example because the background was down when it was sent. */
const LOST_MS = 15 * MINUTE
/** When a database that can't be opened is tried again. After the last one it is left alone until the page is opened. */
const RETRY_MS = [10 * MINUTE, HOUR, 6 * HOUR, 24 * HOUR]
/** From this failure on, the person is told. */
const TELL_AT = 3

/** Inngest delivers it at `slot` (ms). A second one with the same id does nothing. */
const eventAt = (userId: string, slot: number) => ({
  name: "campaign/quests.due",
  id: `campaign-quests-${userId}-${slot}`,
  ts: slot,
  data: { userId, slot },
})

const slotFor = (at: number) => Math.ceil(at / 1000) * 1000

const timesOf = (home: HomeDoc | null): ReminderTimes | null => {
  const { zone, morning, evening, timed } = settingsOf(home)
  return zone ? { zone, morning, evening, timed } : null
}

/**
 * Makes sure that the next look comes in time for the first thing these quests have to say. One that was asked for
 * later is out of date by that, and ends by itself. Called after every change with the quests that changed, and with
 * all of them when the page is opened.
 */
export async function armReminders(userId: string, quests: Quest[]) {
  const home = await findHome(userId)
  const times = timesOf(home)
  const now = Date.now()
  const at = times && nextLook(quests, times, now)
  if (!at) return
  const slot = slotFor(at)
  const all = await homes()
  const { matchedCount } = await all.updateOne(
    {
      _id: userId,
      $or: [
        { slot: { $exists: false } },
        { slot: { $gt: slot } },
        { slot: { $lt: now - LOST_MS } },
      ],
    },
    { $set: { slot } }
  )
  if (!matchedCount) return
  try {
    await inngest.send(eventAt(userId, slot))
  } catch (error) {
    // Nothing is on its way then. The next change, or opening the page, tries again.
    await all.updateOne({ _id: userId, slot }, { $unset: { slot: "" } })
    console.error(
      "Could not queue the next quest reminder",
      error instanceof Error ? error.name : "Error"
    )
  }
}

/** Forgets what was asked for, so that times that were changed count from now on. */
export async function rearmReminders(userId: string, quests: Quest[]) {
  await (await homes()).updateOne({ _id: userId }, { $unset: { slot: "" } })
  await armReminders(userId, quests)
}

const stop = async (userId: string, slot: number, problem?: string) => {
  await (
    await homes()
  ).updateOne(
    { _id: userId, slot },
    { $unset: { slot: "" }, ...(problem ? { $set: { problem } } : {}) }
  )
}

/** The database couldn't be opened: tries again later, tells the person when that goes on, and gives up in the end. */
async function putOff(
  userId: string,
  slot: number,
  home: HomeDoc,
  error: LearningError
) {
  const failures = (home.failures ?? 0) + 1
  const wait = RETRY_MS[failures - 1]
  const problem = error.message
  if (failures === TELL_AT || error.status === NOT_CONNECTED)
    await notifyQuests({
      userId,
      key: `quest:problem:${home.credentialId}:${slot}`,
      title: "Your quest reminders are paused",
      body: problem,
      href: QUESTS_PAGE,
      devices: await reminderDevices(userId, home.devices),
    })
  if (!wait || error.status === NOT_CONNECTED) {
    await stop(userId, slot, problem)
    return { stopped: "The database can't be opened" }
  }
  const next = slotFor(Date.now() + wait)
  await inngest.send(eventAt(userId, next))
  await (
    await homes()
  ).updateOne(
    { _id: userId, slot },
    { $set: { slot: next, failures, problem } }
  )
  return { failed: failures, next: new Date(next).toISOString() }
}

/** Sends what is due now, and asks for the next look. */
export async function sendReminders(userId: string, slot: number) {
  const home = await findHome(userId)
  if (!home || home.slot !== slot)
    return { stopped: "A newer look replaced this one" }
  const times = timesOf(home)
  if (!times || (await isBanned(userId))) {
    await stop(userId, slot)
    return { stopped: "Nobody to remind" }
  }

  const now = Date.now()
  const today = dateOf(now, times.zone)
  let board: Board
  try {
    board = await atHome(userId, (database) =>
      library.readBoard(database, userId, today)
    )
  } catch (error) {
    if (error instanceof LearningError) return putOff(userId, slot, home, error)
    throw error
  }

  const since = Math.max(home.reminded ?? slot - MINUTE, now - TOO_LATE_MS)
  const due = remindersBetween(board.quests, times, since, now)
  if (due.length) {
    const devices = await reminderDevices(userId, home.devices)
    const streak = streakOf(board.days, today)
    for (const reminder of due) {
      const [{ quest }] = reminder.entries
      const isOne = reminder.entries.length === 1
      await notifyQuests({
        userId,
        key: reminderKey(reminder),
        ...reminderText(reminder, streak),
        href: isOne ? `${QUESTS_PAGE}?quest=${quest.id}` : QUESTS_PAGE,
        devices,
      })
    }
  }

  const at = nextLook(board.quests, times, now)
  const all = await homes()
  if (at === null) {
    await all.updateOne(
      { _id: userId, slot },
      {
        $set: { reminded: now },
        $unset: { slot: "", failures: "", problem: "" },
      }
    )
    return { sent: due.length, next: null }
  }
  // Asked for before it is noted: if noting it fails, this runs again and the extra event finds itself out of date.
  const next = slotFor(at)
  await inngest.send(eventAt(userId, next))
  await all.updateOne(
    { _id: userId, slot },
    {
      $set: { slot: next, reminded: now },
      $unset: { failures: "", problem: "" },
    }
  )
  return { sent: due.length, next: new Date(next).toISOString() }
}
