/**
 * What can happen to a quest: it is made, changed, ticked off and finished, and what of it is due when. Pure: ids,
 * days and what was earned come in and go out, and the caller saves them.
 */
import { EFFORTS } from "../options"
import type { Deed, Quest, QuestDraft, Step, StepDraft } from "../types"
import { addDays, daysBetween, weekdayOf } from "./days"

/** A routine remembers its last year, which is all that is shown of it. */
const LOGGED = 400

/** What a step or a round of a routine is worth. */
export const xpOf = ({ effort }: Pick<Quest, "effort">) => EFFORTS[effort].xp

/** For finishing all of it: half of what its steps are worth together. A single step has no more to finish. */
export const bonusOf = ({ effort, steps }: Pick<Quest, "effort" | "steps">) =>
  steps.length > 1 ? Math.round((EFFORTS[effort].xp * steps.length) / 2) : 0

const stepFrom = (
  { title, due, time, minutes }: StepDraft,
  id: string,
  done: string | null = null
): Step => ({ id, title, due, time: due ? time : null, minutes, done })

/** Something to do always has a step, even if that is all there is to it. */
const stepsOf = ({ title, steps, due }: QuestDraft): StepDraft[] =>
  steps.length ? steps : [{ title, due, time: null, minutes: null }]

/** One thing to do, and not a quest with steps: "call mom". It is shown as one line. */
export const isTodo = ({
  kind,
  steps,
  title,
}: Pick<Quest, "kind" | "title"> & { steps: Pick<Step, "title">[] }) =>
  kind === "goal" && steps.length === 1 && steps[0].title === title

export function newQuest(
  draft: QuestDraft,
  { id, today, now, newId }: MakeOptions
): Quest {
  const isRoutine = draft.kind === "routine" && draft.routine !== null
  return {
    id,
    title: draft.title,
    why: draft.why,
    area: draft.area,
    effort: draft.effort,
    kind: isRoutine ? "routine" : "goal",
    steps: isRoutine
      ? []
      : stepsOf(draft).map((step) => stepFrom(step, newId())),
    routine: isRoutine ? { ...draft.routine!, from: today, log: [] } : null,
    due: isRoutine ? null : draft.due,
    remind: draft.remind,
    link: draft.link,
    status: "active",
    finished: null,
    calendar: null,
    createdAt: now,
  }
}

export type MakeOptions = {
  id: string
  today: string
  now: string
  newId: () => string
}

/** A quest and what came of a change to it. `taken`: the things that don't count any more. */
export type Outcome = { quest: Quest; earned: Deed[]; taken: string[] }

const deed = (
  quest: Quest,
  kind: Deed["kind"],
  item: string,
  title: string,
  xp: number,
  day: string
): Deed => ({ quest: quest.id, kind, item, title, area: quest.area, xp, day })

/** Marks a goal as finished once all of its steps are done, and as open again when one is not. */
function settle(quest: Quest, today: string): Outcome {
  if (quest.kind !== "goal") return { quest, earned: [], taken: [] }
  const all = quest.steps.length > 0 && quest.steps.every(({ done }) => done)
  if (all === (quest.status === "done")) return { quest, earned: [], taken: [] }
  if (!all)
    return {
      quest: { ...quest, status: "active", finished: null },
      earned: [],
      taken: ["quest"],
    }
  const finished: Quest = { ...quest, status: "done", finished: today }
  return {
    quest: finished,
    earned: [
      deed(finished, "quest", "quest", quest.title, bonusOf(quest), today),
    ],
    taken: [],
  }
}

/** Puts a changed version in the place of a quest. What was done stays done. */
export function changeQuest(
  quest: Quest,
  draft: QuestDraft,
  { today, newId }: Pick<MakeOptions, "today" | "newId">
): Outcome {
  if (quest.kind === "routine" && quest.routine) {
    return {
      quest: {
        ...quest,
        title: draft.title,
        why: draft.why,
        area: draft.area,
        effort: draft.effort,
        remind: draft.remind,
        link: draft.link,
        routine: { ...quest.routine, ...draft.routine },
      },
      earned: [],
      taken: [],
    }
  }
  const before = new Map(quest.steps.map((step) => [step.id, step]))
  const steps = stepsOf(draft).map((step) => {
    const old = step.id ? before.get(step.id) : undefined
    // The one step of a to-do is called what the to-do is called.
    const title =
      old && isTodo(quest) && step.title === quest.title
        ? draft.title
        : step.title
    return stepFrom({ ...step, title }, old?.id ?? newId(), old?.done ?? null)
  })
  return settle(
    {
      ...quest,
      title: draft.title,
      why: draft.why,
      area: draft.area,
      effort: draft.effort,
      due: draft.due,
      remind: draft.remind,
      link: draft.link,
      steps,
    },
    today
  )
}

/** Ticks a step off, or a routine for a day, or takes the tick back. Null when there is no such step or day. */
export function tick(
  quest: Quest,
  item: string,
  done: boolean,
  today: string
): Outcome | null {
  if (quest.routine) {
    const { log, from } = quest.routine
    if (item < from || item > today) return null
    if (log.includes(item) === done) return { quest, earned: [], taken: [] }
    const next = done
      ? [...log, item].sort().slice(-LOGGED)
      : log.filter((day) => day !== item)
    return {
      quest: { ...quest, routine: { ...quest.routine, log: next } },
      earned: done
        ? [deed(quest, "routine", item, quest.title, xpOf(quest), item)]
        : [],
      taken: done ? [] : [item],
    }
  }
  const step = quest.steps.find(({ id }) => id === item)
  if (!step) return null
  if (Boolean(step.done) === done) return { quest, earned: [], taken: [] }
  const settled = settle(
    {
      ...quest,
      steps: quest.steps.map((one) =>
        one === step ? { ...one, done: done ? today : null } : one
      ),
    },
    today
  )
  return {
    quest: settled.quest,
    earned: [
      ...(done
        ? [deed(quest, "step", step.id, step.title, xpOf(quest), today)]
        : []),
      ...settled.earned,
    ],
    taken: [...(done ? [] : [step.id]), ...settled.taken],
  }
}

/** Gives a step another day. Null when it isn't there, or is done. */
export function moveStep(
  quest: Quest,
  step: string,
  due: string | null,
  time: string | null
): Quest | null {
  if (!quest.steps.some(({ id, done }) => id === step && !done)) return null
  return {
    ...quest,
    // One thing to do is due when its one step is.
    due: isTodo(quest) && quest.due ? due : quest.due,
    steps: quest.steps.map((one) =>
      one.id === step ? { ...one, due, time: due ? time : null } : one
    ),
  }
}

export const doneSteps = ({ steps }: Pick<Quest, "steps">) =>
  steps.filter(({ done }) => done).length

const order = ({ due, time }: Pick<Step, "due" | "time">) =>
  `${due ?? "9999"} ${time ?? "24:00"}`

/** What to do next: the first that is open, unless another one with a day comes before its day. */
export function nextStep({ steps }: Pick<Quest, "steps">): Step | null {
  const open = steps.filter(({ done }) => !done)
  if (!open[0]?.due) return open[0] ?? null
  return open.reduce((best, step) => (order(step) < order(best) ? step : best))
}

/** Whether a routine comes round on a day. */
export const comesRound = ({ routine }: Pick<Quest, "routine">, day: string) =>
  routine !== null &&
  day >= routine.from &&
  (!routine.until || day <= routine.until) &&
  routine.days.includes(weekdayOf(day))

/** Something with a day: a step, a round of a routine, or the day a goal should be finished by. */
export type Entry = {
  quest: Quest
  kind: "step" | "routine" | "finish"
  /** What to tick off. A day to finish by can't be. */
  item: string
  title: string
  day: string
  time: string | null
  minutes: number | null
  done: boolean
}

const byTime = (a: Entry, b: Entry) =>
  `${a.day} ${a.time ?? "24:00"}`.localeCompare(`${b.day} ${b.time ?? "24:00"}`)

/** The most days a routine is written out for. */
const MOST_DAYS = 400

/** Everything with a day from `from` to `until`, in order. */
export function agenda(quests: Quest[], from: string, until: string): Entry[] {
  const entries: Entry[] = []
  const inside = (day: string | null): day is string =>
    day !== null && day >= from && day <= until
  for (const quest of quests) {
    if (quest.status === "paused") continue
    for (const { id, title, due, time, minutes, done } of quest.steps)
      if (inside(due))
        entries.push({
          quest,
          kind: "step",
          item: id,
          title,
          day: due,
          time,
          minutes,
          done: done !== null,
        })
    if (quest.routine) {
      const { time, minutes, log } = quest.routine
      const days = Math.min(MOST_DAYS, daysBetween(from, until))
      for (let index = 0; index <= days; index++) {
        const day = addDays(from, index)
        if (comesRound(quest, day))
          entries.push({
            quest,
            kind: "routine",
            item: day,
            title: quest.title,
            day,
            time,
            minutes,
            done: log.includes(day),
          })
      }
    }
    // The last day goes without saying while a step is due on it.
    const isSaid = quest.steps.some(
      ({ due, done }) => due === quest.due && !done
    )
    if (inside(quest.due) && !isTodo(quest) && !isSaid)
      entries.push({
        quest,
        kind: "finish",
        item: "finish",
        title: quest.title,
        day: quest.due,
        time: null,
        minutes: null,
        done: quest.status === "done",
      })
  }
  return entries.sort(byTime)
}

/** What a day asks for: its steps and routines. The day a goal should be finished by is only good to know. */
export const dueOn = (quests: Quest[], day: string) =>
  agenda(quests, day, day).filter(({ kind }) => kind !== "finish")

/** Steps whose day has gone by, the oldest first. */
export const overdue = (quests: Quest[], today: string) =>
  quests
    .filter(({ status }) => status === "active")
    .flatMap((quest) =>
      quest.steps
        .filter(({ due, done }) => !done && due !== null && due < today)
        .map(
          ({ id, title, due, time, minutes }): Entry => ({
            quest,
            kind: "step",
            item: id,
            title,
            day: due!,
            time,
            minutes,
            done: false,
          })
        )
    )
    .sort(byTime)

/**
 * Gives every open step without a day one, evenly between two days. Steps that have a day keep it, and nothing comes
 * before what stands above it.
 */
export function spreadSteps<
  T extends { due: string | null; done?: string | null },
>(steps: T[], from: string, until: string): T[] {
  const open = steps.filter(({ done }) => !done)
  if (!open.length || until < from) return steps
  const days = daysBetween(from, until)
  let earliest = from
  let place = 0
  return steps.map((step) => {
    if (step.done) return step
    place++
    if (!step.due) {
      const even = addDays(from, Math.round((days * place) / open.length))
      step = { ...step, due: even < earliest ? earliest : even }
    }
    if (step.due! > earliest && step.due! <= until) earliest = step.due!
    return step
  })
}

/** Days in a row a routine was done when it came round. Today only breaks the run once it is over. */
export function routineRun(quest: Quest, today: string) {
  if (!quest.routine) return 0
  const done = new Set(quest.routine.log)
  let run = 0
  for (
    let day = today, back = 0;
    day >= quest.routine.from && back < LOGGED;
    day = addDays(day, -1), back++
  ) {
    if (done.has(day)) run++
    else if (comesRound(quest, day) && day !== today) break
  }
  return run
}
