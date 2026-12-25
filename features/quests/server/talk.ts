import "server-only"
import {
  askAi,
  firstReply,
  speakersOf,
} from "@/features/documents/server/answer"
import { LearningError } from "@/features/learning/server/errors"
import { loadSetup } from "@/features/pika/server/setup"
import { rest, wake } from "@/features/pika/server/state"
import { CARE_ANSWER, needsCare } from "../lib/care"
import {
  planMessage,
  planPrompt,
  readPlan,
  toldQuests,
  type Plan,
} from "../lib/talk"
import type { TalkMessage } from "../types"
import { atHome } from "./home"
import * as library from "./library"

/** Pika's side of a talk about someone's life. It is their own AI that answers, and their own database that keeps it. */

/** An answer has to be there before the platform ends the request, with time left to save it. */
const ANSWER_WITHIN_MS = 46_000
/** Messages that Pika remembers of the talk. */
const TALK_BACK = 14

export type Talked = {
  said: TalkMessage
  answer: TalkMessage
  /** Something that changed on the way, like another AI taking over. */
  note: string
}

export async function talk(
  userId: string,
  { today, time, text }: { today: string; time: string; text: string }
): Promise<Talked> {
  const until = Date.now() + ANSWER_WITHIN_MS

  const keep = async (
    { say, offer, care }: Plan,
    { by, note = "" }: { by?: string; note?: string } = {}
  ): Promise<Talked> => {
    const extra = {
      ...(by ? { by } : {}),
      ...(offer ? { offer } : {}),
      ...(care ? { care } : {}),
    }
    const [said, answer] = await atHome(userId, (database) =>
      library.keepTalk(database, userId, text, { text: say, ...extra })
    )
    return {
      said: { id: said, who: "you", text },
      answer: { id: answer, who: "pika", text: say, ...extra },
      note,
    }
  }

  // This can't wait for an AI, or depend on one.
  if (needsCare(text)) return keep({ say: CARE_ANSWER, care: true })

  const [{ board, before }, setup] = await Promise.all([
    // Closed again while the AI thinks.
    atHome(userId, async (database) => ({
      board: await library.readBoard(database, userId, today),
      before: await library.readTalk(database, userId, TALK_BACK),
    })),
    loadSetup(userId),
  ])
  const { speakers, why, wasResting } = speakersOf(setup)
  if (!speakers.length)
    throw why === "none"
      ? new LearningError(
          "Connect an AI first. Gemini and Groq have a free tier."
        )
      : new LearningError(
          "The AI you use has run out for now. Pika's settings show when it is back.",
          503
        )

  const { quests, about } = board
  const told = toldQuests(quests)
  const instructions = planPrompt({ today, time })
  const message = planMessage(text, {
    about,
    quests: told,
    talk: before,
    today,
  })

  const resting: Promise<void>[] = []
  try {
    const { by, said, note } = await firstReply(
      speakers,
      (speaker, signal) =>
        askAi(
          userId,
          speaker,
          {
            instructions,
            messages: [{ role: "user", content: message }],
            maxOutputTokens: speaker.provider === "groq" ? 2000 : 4000,
          },
          signal
        ),
      (answer) => readPlan(answer, { today, told, quests, about }),
      {
        until,
        onFailure: ({ provider, credentialId }, failure) => {
          resting.push(rest(userId, "think", provider, credentialId, failure))
        },
      }
    )
    if (wasResting.has(by.provider)) void wake(userId, "think", by.provider)
    return await keep(said, { by: by.name, note })
  } finally {
    // Written down before the answer ends: the page asks then which services are left.
    await Promise.all(resting)
  }
}
