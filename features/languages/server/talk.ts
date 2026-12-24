import "server-only"
import {
  answerFrom,
  askAi,
  type Speaker,
  speakersOf,
} from "@/features/documents/server/answer"
import { LearningError } from "@/features/learning/server/errors"
import type { Failure } from "@/features/pika/lib/chain"
import { loadSetup } from "@/features/pika/server/setup"
import { rest, wake } from "@/features/pika/server/state"
import { type Language, levelOf, scriptOf, wordsBefore } from "../lib/catalog"
import { sceneOf } from "../lib/scenes"
import { readReply, type Said, talkMessage, talkPrompt } from "../lib/talk"
import type { Phrase, TalkReply, TalkTurn } from "../types"
import { readChinese, wordFinder } from "./chinese"
import { characters } from "./graded"
import { languageNamed } from "./service"
import { countLearned, findCourse, someLearned } from "./store"

/** Pika's part of a conversation. It is played by the person's own AI, and nothing of it is kept. */

/** An answer has to be there before the platform ends the request. */
const ANSWER_WITHIN_MS = 48_000
/** Words Pika is told that the learner knows: as many of the last ones as of any others. */
const WORDS = 15

/** Has a text ready to be shown: with its pinyin and its words, in Chinese. */
async function phrases(
  language: Language
): Promise<(text: string, reading: string) => Promise<Phrase>> {
  const script = scriptOf(language)
  if (!script)
    return async (text, reading) => ({ text, pieces: [[text]], reading })
  const [{ mend }, words] = await Promise.all([characters(), wordFinder()])
  return async (text) => {
    const written = mend(text, script)
    return {
      text: written,
      pieces: await readChinese(written),
      words: words(written),
      reading: "",
    }
  }
}

const LOST = "Pika lost the thread. Try again."

/** What the first AI says that keeps to the form it was asked for. */
export async function firstReply(
  speakers: Speaker[],
  ask: (speaker: Speaker, signal: AbortSignal) => AsyncIterable<string>,
  read: (answer: string) => Said | null,
  {
    until,
    onFailure,
  }: {
    until: number
    onFailure: (speaker: Speaker, failure: Failure) => void
  }
): Promise<{ by: Speaker; said: Said; note: string }> {
  const nobodyLeaves = new AbortController().signal
  let left = speakers
  let note = ""
  while (left.length) {
    const answers = answerFrom(left, ask, {
      left: nobodyLeaves,
      until,
      onFailure,
    })
    let step = await answers.next()
    for (; !step.done; step = await answers.next())
      if (step.value.kind === "switched") note = step.value.note
    const { value } = step
    if (!value.by)
      throw new LearningError(value.failures.at(-1)?.message ?? LOST, 503)
    const said = read(value.text)
    if (said) return { by: value.by, said, note }
    left = left.slice(left.indexOf(value.by) + 1)
  }
  throw new LearningError(LOST, 503)
}

export type TalkRequest = {
  language: string
  scene: string
  /** What was said so far, the last by the learner. Empty: Pika speaks first. */
  turns: TalkTurn[]
}

export async function talk(
  userId: string,
  { language: id, scene: about, turns }: TalkRequest
): Promise<TalkReply> {
  const until = Date.now() + ANSWER_WITHIN_MS
  const language = languageNamed(id)
  const scene = sceneOf(about)
  if (!scene) throw new LearningError("We don't have that scene.", 404)
  const [course, learned, some, setup, phrase] = await Promise.all([
    findCourse(userId, id),
    countLearned(userId, id),
    someLearned(userId, id, WORDS),
    loadSetup(userId),
    phrases(language),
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

  const instructions = talkPrompt({
    language,
    scene,
    level: levelOf(language, course.level),
    known: wordsBefore(language, course.level) + learned,
    words: some.map(({ word }) => word.text),
  })
  const message = talkMessage(turns)
  const last = turns.at(-1)
  const answered = last?.who === "you" ? last.text : null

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
            maxOutputTokens: speaker.provider === "groq" ? 1500 : 2500,
          },
          signal
        ),
      (answer) =>
        readReply(answer, {
          language,
          goals: scene.goals.length,
          last: answered,
        }),
      {
        until,
        onFailure: ({ provider, credentialId }, failure) => {
          resting.push(rest(userId, "think", provider, credentialId, failure))
        },
      }
    )
    if (wasResting.has(by.provider)) void wake(userId, "think", by.provider)

    const { say, judged, correction, ideas, reached } = said
    const [spoken, heard, better, next] = await Promise.all([
      phrase(say.text, say.reading),
      answered === null ? null : phrase(answered, ""),
      correction && phrase(correction.text, correction.reading),
      Promise.all(
        ideas.map(async ({ text, reading, translation }) => ({
          ...(await phrase(text, reading)),
          translation,
        }))
      ),
    ])
    return {
      say: { ...spoken, translation: say.translation },
      heard,
      judged,
      correction: better && { ...better, why: correction?.why ?? "" },
      ideas: next,
      reached,
      note,
    }
  } finally {
    // Written down before the answer ends: the page asks then which services are left.
    await Promise.all(resting)
  }
}
