/**
 * Quests to start from, without an AI: things many people have to do or put off. The days are counted from the day
 * they are taken, and everything can be changed first. They hold in any country, so they name no office or exam.
 */
import type { AreaId, Effort } from "../options"
import type { QuestDraft, QuestLink } from "../types"
import { addDays } from "./days"

type ReadyMade = {
  id: string
  title: string
  about: string
  area: AreaId
  effort: Effort
  /** What to do, and on which day after the start. */
  steps?: [string, number][]
  routine?: { days: number[]; time: string | null; minutes: number | null }
  link?: QuestLink
}

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]
const WEEKDAYS = [1, 2, 3, 4, 5]

export const READY_MADE: ReadyMade[] = [
  {
    id: "licence",
    title: "Get my driver's licence",
    about: "From the first form to the driving test",
    area: "paperwork",
    effort: "hard",
    steps: [
      ["Find out which papers, fees and tests are needed", 1],
      ["Get my papers, a photo and an eye test", 5],
      ["Apply for the learner's permit", 8],
      ["Study the signs and rules", 14],
      ["Take two practice theory tests", 19],
      ["Pass the theory test", 23],
      ["Book driving lessons", 25],
      ["Practise driving until it feels easy", 50],
      ["Book the driving test", 52],
      ["Pass the driving test", 65],
    ],
  },
  {
    id: "jobs",
    title: "Apply for jobs",
    about: "A little every weekday, with your job list one click away",
    area: "career",
    effort: "medium",
    routine: { days: WEEKDAYS, time: "10:00", minutes: 45 },
    link: { to: "jobs" },
  },
  {
    id: "resume",
    title: "Get ready to apply",
    about: "Resume, profile and a list of places you want to work",
    area: "career",
    effort: "medium",
    steps: [
      ["Write down what I did and what I'm proud of", 1],
      ["Bring my resume up to date", 3],
      ["Ask someone to read it", 4],
      ["Update my online profile", 6],
      ["List 15 places I'd like to work", 8],
      ["Practise the five most common interview questions", 11],
    ],
    link: { to: "jobs" },
  },
  {
    id: "semester",
    title: "Get through this semester",
    about: "Every deadline in one place, and nothing left to the last night",
    area: "study",
    effort: "medium",
    steps: [
      ["Write down every deadline and exam date", 1],
      ["List what is still missing in each subject", 2],
      ["Finish the most urgent assignment", 5],
      ["Ask about what I didn't understand", 7],
      ["Catch up on notes", 12],
      ["Finish the next assignment", 18],
      ["Work through a past exam in each subject", 28],
      ["Hand in everything that is left", 35],
    ],
  },
  {
    id: "exam",
    title: "Prepare for an exam",
    about: "Two weeks from the first page to the day before",
    area: "study",
    effort: "medium",
    steps: [
      ["List the topics and mark the ones I'm unsure about", 0],
      ["Study the hardest topic", 2],
      ["Study the second hardest topic", 4],
      ["Go through everything else", 8],
      ["Do a past exam against the clock", 10],
      ["Repeat what went wrong", 12],
      ["Pack my things and go to bed early", 13],
    ],
  },
  {
    id: "learn",
    title: "Learn something new",
    about: "Half an hour a day, with a learning plan if you like",
    area: "study",
    effort: "easy",
    routine: { days: WEEKDAYS, time: "19:00", minutes: 30 },
  },
  {
    id: "passport",
    title: "Renew my passport",
    about: "Papers, photo, appointment, done",
    area: "paperwork",
    effort: "easy",
    steps: [
      ["Check when it runs out and what I need", 1],
      ["Get a new photo", 4],
      ["Fill in the form and collect my papers", 6],
      ["Book the appointment", 7],
      ["Go there and pay the fee", 18],
      ["Pick it up", 45],
    ],
  },
  {
    id: "fit",
    title: "Work out",
    about: "Three times a week is plenty",
    area: "health",
    effort: "medium",
    routine: { days: [1, 3, 5], time: "18:00", minutes: 45 },
  },
  {
    id: "checkup",
    title: "Look after my health",
    about: "The appointments everyone puts off",
    area: "health",
    effort: "easy",
    steps: [
      ["Book a check-up with my doctor", 1],
      ["Book the dentist", 2],
      ["Refill what I take regularly", 4],
      ["Go to the check-up", 14],
      ["Go to the dentist", 20],
    ],
  },
  {
    id: "money",
    title: "Get my money in order",
    about: "Know where it goes, and put a little aside",
    area: "money",
    effort: "easy",
    steps: [
      ["Write down what comes in and what goes out each month", 1],
      ["Cancel subscriptions I don't use", 3],
      ["Set a limit for the week", 5],
      ["Start a transfer to savings, however small", 7],
      ["Look back at how the month went", 30],
    ],
  },
  {
    id: "moving",
    title: "Move to a new place",
    about: "From the first viewing to the last box",
    area: "home",
    effort: "hard",
    steps: [
      ["Decide on a budget and the parts of town I like", 2],
      ["See at least three places", 14],
      ["Sign the contract", 24],
      ["Tell my landlord, the bank and the post", 28],
      ["Book help or a van", 32],
      ["Pack everything but the basics", 42],
      ["Move", 45],
      ["Register my new address", 50],
    ],
  },
  {
    id: "tidy",
    title: "Tidy up for 15 minutes",
    about: "Small and every day, so it never piles up",
    area: "home",
    effort: "easy",
    routine: { days: EVERY_DAY, time: "18:30", minutes: 15 },
  },
  {
    id: "touch",
    title: "Call someone I care about",
    about: "Once a week, just to talk",
    area: "people",
    effort: "easy",
    routine: { days: [0], time: "17:00", minutes: 30 },
  },
]

export function readyMade(id: string, today: string): QuestDraft | null {
  const found = READY_MADE.find((one) => one.id === id)
  if (!found) return null
  const steps = (found.steps ?? []).map(([title, after]) => ({
    title,
    due: addDays(today, after),
    time: null,
    minutes: null,
  }))
  return {
    title: found.title,
    why: "",
    area: found.area,
    effort: found.effort,
    kind: found.routine ? "routine" : "goal",
    steps,
    routine: found.routine ? { ...found.routine, until: null } : null,
    due: steps.at(-1)?.due ?? null,
    remind: true,
    link: found.link ?? null,
  }
}
