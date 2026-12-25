import type { AreaId, Effort } from "./options"

/** Days are "2026-12-24" and times "17:30", as the person's own clock shows them. They have no time zone. */

export type Step = {
  id: string
  title: string
  /** Null: no day yet. */
  due: string | null
  /** Only with a day. */
  time: string | null
  /** How long it takes, for the calendar. Null: half an hour. */
  minutes: number | null
  /** The day it was done. */
  done: string | null
}

export type Routine = {
  /** The days of the week it comes round. 0 is Sunday. */
  days: number[]
  time: string | null
  minutes: number | null
  from: string
  until: string | null
  /** The days it was done, the last at the end. */
  log: string[]
}

/** Where in the app a quest goes on. */
export type QuestLink = { to: "jobs" } | { to: "learning"; subject: string }

/** What the person's Google Calendar has of a quest. */
export type InCalendar = {
  calendarId: string
  /** Events keep the time zone they were made in: an appointment doesn't move when its owner travels. */
  zone: string
  /** The ids of its events are made from this, so sending one twice can't make two. */
  key: string
  /** By step, or "routine" or "finish": the event, and what was last sent of it. */
  events: Record<string, { id: string; sent: string }>
  /** Why the last change didn't arrive there. */
  problem: string | null
}

export type Quest = {
  id: string
  title: string
  /** Why it matters, in the person's own words. */
  why: string
  area: AreaId
  effort: Effort
  /** Something to get done, step by step, or something that comes round. */
  kind: "goal" | "routine"
  steps: Step[]
  routine: Routine | null
  /** The day a goal should be finished by. */
  due: string | null
  remind: boolean
  link: QuestLink | null
  status: "active" | "paused" | "done"
  /** The day it was finished. */
  finished: string | null
  calendar: InCalendar | null
  createdAt: string
}

export type StepDraft = Pick<Step, "title" | "due" | "time" | "minutes"> & {
  /** Of a step that is there already. */
  id?: string
}

/** A quest as it is written down, by the person or by Pika, before it is saved. */
export type QuestDraft = Pick<
  Quest,
  "title" | "why" | "area" | "effort" | "kind" | "due" | "remind" | "link"
> & {
  steps: StepDraft[]
  routine: Pick<Routine, "days" | "time" | "minutes" | "until"> | null
}

/** Something that was done and what it was worth. It stays when the quest is deleted. */
export type Deed = {
  quest: string
  /** The step, the day of a routine, or "quest" for finishing all of it. */
  item: string
  kind: "step" | "routine" | "quest"
  title: string
  area: AreaId
  xp: number
  day: string
}

export type DayTotal = { day: string; xp: number; deeds: number }

export type Totals = {
  xp: number
  /** Steps and rounds of a routine. */
  deeds: number
  quests: number
  areas: Partial<Record<AreaId, number>>
}

/** Everything the page shows, read from the person's own database. */
export type Board = {
  quests: Quest[]
  /** The days something was done on, of the last year. */
  days: DayTotal[]
  totals: Totals
  /** What was done last, the newest first. */
  recent: Deed[]
  /** What Pika should know about the person, in their words. */
  about: string
}

/** Another day for a step, or no day at all. */
export type Move = {
  quest: string
  step: string
  due: string | null
  time: string | null
}

/** What Pika would like to change about quests that are there. */
export type Change =
  | { do: "done"; quest: string; step: string | null; label: string }
  | {
      do: "move"
      quest: string
      step: string
      due: string
      time: string | null
      label: string
    }
  | { do: "add"; quest: string; steps: StepDraft[]; label: string }

/** What Pika suggests with an answer. Nothing of it happens before the person says so. */
export type Offer = {
  quests: QuestDraft[]
  changes: Change[]
  /** Something worth knowing next time, for the note about the person. */
  remember: string
  /** What was taken: the number of a quest, "c" and the number of a change, or "remember". */
  taken: string[]
}

/** Where reminders go: every device with push turned on, or the ones that were chosen. */
export type DeviceChoice = {
  all: boolean
  /** Sign-ins that were chosen. One without push gets it as soon as it is turned on there. */
  sessions: string[]
  /** Devices that were chosen, by their push address in our own list. */
  subscriptions: string[]
  /** The sign-ins there were at the time, to notice a new one. */
  known: string[]
}

/** A device of someone, as they choose from it where reminders go. */
export type QuestDevice = {
  /** The sign-in, and the push address in our own list. One of them can be missing. */
  session: string | null
  subscription: string | null
  name: string
  mobile: boolean
  /** The one they are looking at now. */
  current: boolean
  /** Push is turned on there, so a reminder can reach it. */
  push: boolean
  chosen: boolean
  /** It signed in after the devices were chosen. */
  isNew: boolean
  lastActive: Date
}

/** What someone decided about reminders and their calendar. The app keeps this itself. */
export type Settings = {
  /** Their time zone, as their browser said it last. */
  zone: string | null
  morning: string | null
  evening: string | null
  timed: boolean
  /** The calendar quests go into. Null: their main one. */
  calendar: { id: string; name: string } | null
  /** New quests go into the calendar by themselves. */
  autoCalendar: boolean
}

export type TalkMessage = {
  id: number
  who: "you" | "pika"
  text: string
  /** The AI that answered. */
  by?: string
  offer?: Offer
  /** They may be in danger: the page shows where to find help. */
  care?: boolean
}
