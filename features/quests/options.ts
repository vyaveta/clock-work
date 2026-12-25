/** What a quest can be about, how much work it is, and how much of everything there can be. */

export const AREAS = {
  career: { label: "Work", about: "Jobs, applications, your career" },
  study: { label: "Learning", about: "School, college, exams, new skills" },
  paperwork: { label: "Paperwork", about: "Licences, forms, appointments" },
  health: { label: "Health", about: "Sport, sleep, food, the doctor" },
  home: { label: "Home", about: "Your place, chores, moving" },
  money: { label: "Money", about: "Bills, saving, taxes" },
  people: { label: "People", about: "Family, friends, partners" },
  fun: { label: "Fun", about: "Hobbies, trips, things you put off" },
  other: { label: "Other", about: "Everything else" },
} as const
export type AreaId = keyof typeof AREAS
export const AREA_IDS = Object.keys(AREAS) as AreaId[]
export const isArea = (value: unknown): value is AreaId =>
  typeof value === "string" && Object.hasOwn(AREAS, value)

/** How much work each step of a quest is, and what doing one is worth. */
export const EFFORTS = {
  easy: { label: "Easy", about: "A few minutes each", xp: 10 },
  medium: { label: "Medium", about: "An hour or so each", xp: 20 },
  hard: { label: "Hard", about: "Takes real effort", xp: 40 },
} as const
export type Effort = keyof typeof EFFORTS
export const EFFORT_IDS = Object.keys(EFFORTS) as Effort[]

export const LIMITS = {
  quests: 300,
  /** Made in one go, by Pika or from a ready-made set. */
  atOnce: 12,
  steps: 40,
  title: 120,
  step: 160,
  why: 600,
  about: 1500,
  /** One thing said to Pika. */
  message: 2000,
  /** Of a step or a routine, in the calendar. */
  minutes: 12 * 60,
} as const

/** From Monday to Sunday, as the buttons stand. 0 is Sunday, as in JavaScript. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0]
export const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
]

/** When reminders come, until someone changes it. */
export const REMINDER_DEFAULTS = {
  morning: "08:00",
  evening: "20:00",
  timed: true,
} as const

export const QUESTS_PAGE = "/campaigns/quests"
/** Where they are taken to another database. */
export const MOVE_QUESTS = `${QUESTS_PAGE}?tab=settings&move=true`
