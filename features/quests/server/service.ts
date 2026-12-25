import "server-only"
import { createId } from "@paralleldrive/cuid2"
import type { Database } from "@/features/databases/server/postgres"
import { LearningError } from "@/features/learning/server/errors"
import { afterResponse } from "@/features/notifications/server/after"
import { draftOf } from "../lib/draft"
import {
  changeQuest,
  moveStep,
  newQuest,
  tick,
  type Outcome,
} from "../lib/quest"
import { LIMITS } from "../options"
import type { Board, Change, Move, Quest, QuestDraft, Settings } from "../types"
import { clearCalendar, freshPlace, newPlace, syncCalendar } from "./calendar"
import { atHome, changeHome, findHome, moveHome, settingsOf } from "./home"
import * as library from "./library"
import { armReminders, rearmReminders } from "./reminders"

/** What can be done with quests. All of it goes to the person's own database, so it is slow and not in tRPC. */

const questGone = () =>
  new LearningError(
    "That quest was not found. It may have been deleted somewhere else.",
    404
  )

/** Reminders and the calendar follow a change once the person has their answer. */
const follow = (userId: string, quests: Quest[]) =>
  afterResponse(async () => {
    await armReminders(userId, quests)
    for (const { id, calendar } of quests)
      if (calendar) await syncCalendar(userId, id)
  }, "Life Quests")

const unchanged = (quest: Quest): Outcome => ({ quest, earned: [], taken: [] })

/** Changes a quest as it is at that moment, also when it was changed in another tab a second ago. */
async function changeIn(
  database: Database,
  userId: string,
  id: string,
  /** Null when what should change isn't there any more. */
  change: (quest: Quest) => Outcome | null
): Promise<Outcome> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const found = await library.findQuest(database, userId, id)
    if (!found) throw questGone()
    const outcome = change(found.quest)
    if (!outcome)
      throw new LearningError("That is no longer a part of this quest.", 404)
    if (
      outcome.quest === found.quest ||
      (await library.saveQuest(
        database,
        userId,
        outcome.quest,
        found.version,
        outcome
      ))
    )
      return outcome
  }
  throw new LearningError(
    "This quest is being changed somewhere else. Try again.",
    409
  )
}

async function change(
  userId: string,
  id: string,
  work: (quest: Quest) => Outcome | null
): Promise<Outcome> {
  const outcome = await atHome(userId, (database) =>
    changeIn(database, userId, id, work)
  )
  await follow(userId, [outcome.quest])
  return outcome
}

/** Everything the page shows. Opening it also gets reminders going again, should they have stopped. */
export async function openBoard(
  userId: string,
  { today, zone }: { today: string; zone: string }
): Promise<Board> {
  const { board, home } = await atHome(userId, async (database, home) => ({
    board: await library.readBoard(database, userId, today),
    home,
  }))
  // Reminders come by the clock of the device that is used.
  const hasMoved = home?.zone !== zone
  if (hasMoved || home?.problem)
    await changeHome(userId, { zone }, ["problem", "failures"])
  await afterResponse(
    () =>
      hasMoved
        ? rearmReminders(userId, board.quests)
        : armReminders(userId, board.quests),
    "Life Quests"
  )
  return board
}

export async function createQuests(
  userId: string,
  {
    today,
    drafts,
    from,
  }: {
    today: string
    drafts: QuestDraft[]
    /** Suggestions of Pika that these were made from. */
    from?: { message: number; taken: string[] }
  }
): Promise<{ quests: Quest[] }> {
  const quests = await atHome(userId, async (database, home) => {
    const settings = settingsOf(home)
    const now = new Date().toISOString()
    const made = drafts.map((draft): Quest => {
      const quest = newQuest(draft, {
        id: createId(),
        today,
        now,
        newId: createId,
      })
      return settings.autoCalendar && settings.zone
        ? { ...quest, calendar: newPlace(settings, settings.zone) }
        : quest
    })
    if (!(await library.insertQuests(database, userId, made)))
      throw new LearningError(
        `You can have up to ${LIMITS.quests} quests. Delete some that are done.`,
        403
      )
    if (from)
      await library.markTaken(database, userId, from.message, from.taken)
    return made
  })
  await follow(userId, quests)
  return { quests }
}

export const updateQuest = (
  userId: string,
  { today, id, draft }: { today: string; id: string; draft: QuestDraft }
) =>
  change(userId, id, (quest) =>
    changeQuest(quest, draft, { today, newId: createId })
  )

export const tickItem = (
  userId: string,
  {
    today,
    id,
    item,
    done,
  }: { today: string; id: string; item: string; done: boolean }
) => change(userId, id, (quest) => tick(quest, item, done, today))

/** Gives steps another day, of several quests at once. Those that are done or gone by now are left out. */
export async function moveSteps(
  userId: string,
  { moves }: { moves: Move[] }
): Promise<{ quests: Quest[] }> {
  const byQuest = Map.groupBy(moves, ({ quest }) => quest)
  const quests = await atHome(userId, async (database) => {
    const moved: Quest[] = []
    for (const [id, steps] of byQuest) {
      const { quest } = await changeIn(database, userId, id, (quest) =>
        unchanged(
          steps.reduce(
            (now, { step, due, time }) => moveStep(now, step, due, time) ?? now,
            quest
          )
        )
      )
      moved.push(quest)
    }
    return moved
  })
  await follow(userId, quests)
  return { quests }
}

/** A quest that is paused is not due and reminds nobody. */
export const pauseQuest = (
  userId: string,
  { id, paused }: { id: string; paused: boolean }
) =>
  change(userId, id, (quest) =>
    unchanged(
      quest.status === "done" || (quest.status === "paused") === paused
        ? quest
        : { ...quest, status: paused ? "paused" : "active" }
    )
  )

export async function removeQuest(userId: string, { id }: { id: string }) {
  const quest = await atHome(userId, (database) =>
    library.dropQuest(database, userId, id)
  )
  const calendar = quest?.calendar
  if (calendar)
    await afterResponse(() => clearCalendar(userId, calendar), "Life Quests")
  return { id }
}

export async function saveAbout(userId: string, { about }: { about: string }) {
  await atHome(userId, (database) => library.saveAbout(database, userId, about))
  return { about }
}

/**
 * Puts a quest into the person's Google Calendar, or takes it out again. When Google takes nothing of it, the quest
 * comes back without a place in the calendar, and `problem` says why.
 */
export async function setCalendar(
  userId: string,
  { id, on, zone }: { id: string; on: boolean; zone: string }
): Promise<{ quest: Quest; problem: string | null }> {
  if (on) {
    const settings = settingsOf(await findHome(userId))
    await atHome(userId, (database) =>
      changeIn(database, userId, id, (quest) =>
        unchanged({
          ...quest,
          calendar: quest.calendar
            ? freshPlace(quest.calendar)
            : newPlace(settings, zone),
        })
      )
    )
    const quest = await syncCalendar(userId, id)
    if (!quest) throw questGone()
    const { events = {}, problem = null } = quest.calendar ?? {}
    // Nothing of it arrived, so it isn't in there: most likely Google has to be connected first.
    if (problem && !Object.keys(events).length) {
      const { quest: left } = await atHome(userId, (database) =>
        changeIn(database, userId, id, (now) =>
          unchanged({ ...now, calendar: null })
        )
      )
      return { quest: left, problem }
    }
    return { quest, problem }
  }
  let place: Quest["calendar"] = null
  const { quest } = await atHome(userId, (database) =>
    changeIn(database, userId, id, (now) => {
      place = now.calendar
      return unchanged(now.calendar ? { ...now, calendar: null } : now)
    })
  )
  const { problem } = place
    ? await clearCalendar(userId, place)
    : { problem: null }
  return { quest, problem }
}

/** What Pika suggested about quests that are there, once the person agreed. */
function applyChange(
  suggested: Change,
  today: string
): (quest: Quest) => Outcome | null {
  return (quest) => {
    switch (suggested.do) {
      case "done":
        return tick(
          quest,
          suggested.step ?? (quest.routine ? today : ""),
          true,
          today
        )
      case "move": {
        const moved = moveStep(
          quest,
          suggested.step,
          suggested.due,
          suggested.time
        )
        return moved && unchanged(moved)
      }
      case "add": {
        const draft = draftOf(quest)
        const steps = [...draft.steps, ...suggested.steps]
        return quest.kind === "goal" && steps.length <= LIMITS.steps
          ? changeQuest(quest, { ...draft, steps }, { today, newId: createId })
          : null
      }
    }
  }
}

/** Does what Pika suggested in a message: changes to quests, and something to remember about the person. */
export async function takeOffer(
  userId: string,
  { today, message, items }: { today: string; message: number; items: string[] }
): Promise<{ outcomes: Outcome[]; about: string | null }> {
  const result = await atHome(userId, async (database) => {
    const talk = await library.readTalk(database, userId, 100)
    const offer = talk.find(({ id }) => id === message)?.offer
    if (!offer)
      throw new LearningError("That suggestion is not there any more.", 404)
    const wanted = items.filter((item) => !offer.taken.includes(item))
    const outcomes: Outcome[] = []
    for (const [index, suggested] of offer.changes.entries())
      if (wanted.includes(`c${index}`))
        outcomes.push(
          await changeIn(
            database,
            userId,
            suggested.quest,
            applyChange(suggested, today)
          )
        )
    let about: string | null = null
    if (wanted.includes("remember") && offer.remember) {
      const board = await library.readBoard(database, userId, today)
      about = [board.about, offer.remember].filter(Boolean).join("\n")
      if (about.length > LIMITS.about)
        throw new LearningError(
          "Pika's note about you is full. Take something out of it in Settings first."
        )
      await library.saveAbout(database, userId, about)
    }
    if (wanted.length)
      await library.markTaken(database, userId, message, wanted)
    return { outcomes, about }
  })
  await follow(
    userId,
    result.outcomes.map(({ quest }) => quest)
  )
  return result
}

/** The talk with Pika so far. */
export const openTalk = async (userId: string) => ({
  messages: await atHome(userId, (database) =>
    library.readTalk(database, userId, 60)
  ),
})

export async function clearTalk(userId: string) {
  await atHome(userId, (database) => library.dropTalk(database, userId))
  return { messages: [] }
}

/** Uses another of their databases for the quests. */
export async function changeDatabase(
  userId: string,
  { id, bring }: { id: string; bring: boolean }
) {
  await moveHome(userId, id, bring)
  return { id }
}

/** Saves when reminders come and where new quests go. */
export async function saveSettings(userId: string, settings: Settings) {
  const { zone, ...rest } = settings
  await changeHome(userId, { ...rest, ...(zone ? { zone } : {}) })
  await afterResponse(async () => {
    const today = new Date().toISOString().slice(0, 10)
    const { quests } = await atHome(userId, (database) =>
      library.readBoard(database, userId, today)
    )
    await rearmReminders(userId, quests)
  }, "Life Quests")
}
