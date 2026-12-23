import "server-only"
import { after } from "next/server"
import type { ProviderId } from "@/features/learning/types"
import { chainFor } from "@/features/pika/lib/chain"
import { loadSetup } from "@/features/pika/server/setup"
import { rest, wake } from "@/features/pika/server/state"
import type { Message as Turn } from "@/features/pika/server/think"
import { cited, withoutCites } from "../lib/cite"
import { filePrompt, passagesText, ROOM } from "../lib/prompt"
import { keyOf } from "../lib/rank"
import type { Aim, AnswerLine, LearningFile, Message, Source } from "../types"
import { answerFrom, askAi, type Speaker } from "./answer"
import { databasesFor, inDatabase, inDatabases } from "./databases"
import { embedQuestion } from "./embed"
import { embeddersOf } from "./embedders"
import * as library from "./library"
import { read, search, type Choice } from "./look"
import { conversationId, filesOf } from "./service"

/** A question about someone's files, from finding the right passages to keeping the answer. */

type Setup = Awaited<ReturnType<typeof loadSetup>>

/** The person's AI services that can answer now, in their order. */
export function speakersOf({ settings, keys, statuses }: Setup) {
  const links = chainFor("think", settings.think, { keys, statuses }).flatMap(
    ({ service, slot, key, problem }) => {
      const model = slot.model ?? service.models?.[0]?.id
      return key && model
        ? [
            {
              resting: problem?.kind === "resting" ? problem.reason : null,
              speaker: {
                provider: service.id as ProviderId,
                name: service.name,
                credentialId: key.id,
                model,
              } satisfies Speaker,
            },
          ]
        : []
    }
  )
  const ready = links.filter(({ resting }) => !resting)
  // One that only had too much to do a moment ago is better than none.
  const usable = ready.length
    ? ready
    : links.filter(({ resting }) => resting === "busy")
  return {
    speakers: usable.map(({ speaker }) => speaker),
    why: links.length ? ("resting" as const) : ("none" as const),
    wasResting: new Set(
      usable.flatMap(({ resting, speaker }) =>
        resting ? [speaker.provider] : []
      )
    ),
  }
}

/** The end of the conversation, as much of it as an AI gets beside the passages. */
export function turnsOf(history: Message[], room: number): Turn[] {
  const turns: Turn[] = []
  let left = room
  for (const { who, text } of history.slice(-6).reverse()) {
    // Its numbers belong to the passages of that time.
    const said = who === "pika" ? withoutCites(text) : text
    const content = said.length > 1500 ? `${said.slice(0, 1500)} …` : said
    left -= content.length
    if (left < 0) break
    if (content.trim())
      turns.unshift({ role: who === "you" ? "user" : "assistant", content })
  }
  // What an AI is sent starts with the person, and takes turns.
  while (turns[0]?.role === "assistant") turns.shift()
  return turns.filter((turn, index) => turn.role !== turns[index + 1]?.role)
}

/** An answer has to be there before the platform ends the request. */
const ANSWER_WITHIN_MS = 50_000

export type Question = {
  file: string
  question: string
  aim: Aim | null
  aloud: boolean
}

/** Sends lines as they come, and goes on to the end when nobody is listening any more. */
function lines(
  work: (send: (line: AnswerLine) => void, left: AbortSignal) => Promise<void>
): Response {
  const left = new AbortController()
  const encoder = new TextEncoder()
  let job = Promise.resolve()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (line: AnswerLine) => {
        if (!left.signal.aborted)
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`))
      }
      job = work(send, left.signal)
        .catch((error: unknown) => {
          console.error(
            "Answering about a file failed",
            error instanceof Error ? error.name : "Error"
          )
          send({ kind: "failed", message: "Something went wrong. Try again." })
        })
        .finally(() => {
          if (!left.signal.aborted) controller.close()
        })
    },
    cancel() {
      left.abort()
    },
  })
  after(() => job)
  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      // Squeezing it together would hold the words back.
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  })
}

/** Where a passage is, without what it says. */
const where = ({
  n,
  file,
  name,
  page,
  guessed,
  heading,
  position,
}: Source) => ({
  n,
  file,
  name,
  page,
  guessed,
  heading,
  position,
})

/**
 * What the files say about a question, for every AI that may get to answer it. `rooms` is how much each of them
 * takes. The best few passages are always read: they are shown when no AI answers. `conversation`: where to look for
 * what was said before.
 */
async function find(
  userId: string,
  files: LearningFile[],
  {
    question,
    aim,
    rooms,
    conversation,
  }: {
    question: string
    aim: Aim | null
    rooms: Parameters<Choice>[0][]
    conversation: string | null
  }
) {
  // The first is where the newest file is, and with it the conversation.
  const groups = await databasesFor(userId, files)
  const found = await inDatabases(
    groups.map(({ url }) => url),
    async (opened) => {
      const databases = opened.map((database, index) => ({
        database,
        files: groups[index].files.map(({ id }) => id),
      }))
      const history = conversation
        ? await library.messagesOf(opened[0], conversation, 8)
        : []
      const { choice, best, spots } = await search({
        question,
        aim,
        history,
        files,
        databases,
        embed: (mark, text) => vectorFor(userId, mark, text),
      })
      // Everything that may be needed is read now, so the database can be let go.
      const chosen = new Set([
        ...best.map(keyOf),
        ...rooms.flatMap((room) => choice(room).spots.map(keyOf)),
      ])
      const passages = await read(
        databases,
        files,
        spots.filter((spot) => chosen.has(keyOf(spot)))
      )
      return { history, choice, best, passages }
    }
  )
  return { ...found, url: groups[0].url }
}

/** A live conversation answers by itself, and more would only keep it waiting. */
const LIVE_ROOM = { whole: 12_000, part: 9_000 }

/** What someone's files say about a question, as text for the AI they are talking with. */
export async function lookUp(
  userId: string,
  { file, question }: { file: string; question: string }
): Promise<string> {
  const files = await filesOf(userId, file)
  const { passages } = await find(userId, files, {
    question,
    aim: null,
    rooms: [LIVE_ROOM],
    conversation: null,
  })
  return passagesText(passages, files.length === 1)
}

export async function askAboutFiles(
  userId: string,
  { file, question, aim, aloud }: Question
): Promise<Response> {
  const until = Date.now() + ANSWER_WITHIN_MS
  const [files, setup] = await Promise.all([
    filesOf(userId, file),
    loadSetup(userId),
  ])
  const { speakers, why, wasResting } = speakersOf(setup)
  const conversation = conversationId(userId, file)
  const found = await find(userId, files, {
    question,
    aim,
    rooms: speakers.map(({ provider }) => ROOM[provider]),
    conversation,
  })

  /** What was said is kept in the person's own database, or at least shown. */
  const keep = async (text: string, by: string | null, sources: Source[]) => {
    try {
      await inDatabase(found.url, (database) =>
        library.keepMessages(database, conversation, question, {
          text,
          by,
          sources: sources.map(where),
        })
      )
      return true
    } catch {
      return false
    }
  }

  /** What fits best, when no AI answers. */
  const showFound = async (send: (line: AnswerLine) => void) => {
    const sources = found.best.flatMap((place) =>
      found.passages.filter((passage) => keyOf(passage) === keyOf(place))
    )
    send({ kind: "found", why, sources })
    const saved = sources.length > 0 && (await keep("", null, sources))
    send({ kind: "done", saved, text: "", sources })
  }
  if (!speakers.length) return lines(showFound)

  return lines(async (send, left) => {
    // Written down before the answer ends: the page asks then which services are left.
    const resting: Promise<void>[] = []
    const { passages, history, choice } = found
    const known = new Set(passages.map(({ n }) => n))
    const answers = answerFrom(
      speakers,
      (speaker, signal) => {
        const room = ROOM[speaker.provider]
        const { spots, from } = choice(room)
        const own = new Set(spots.map(keyOf))
        return askAi(
          userId,
          speaker,
          {
            instructions: filePrompt({
              files,
              passages: passages.filter((passage) => own.has(keyOf(passage))),
              from,
              aim,
              aloud,
              room: room.part,
              language: setup.settings.language,
            }),
            messages: [
              ...turnsOf(history, Math.min(8000, room.part / 4)),
              { role: "user", content: question },
            ],
            maxOutputTokens: speaker.provider === "groq" ? 1500 : 2500,
          },
          signal
        )
      },
      {
        left,
        until,
        onFailure: ({ provider, credentialId }, failure) => {
          resting.push(rest(userId, "think", provider, credentialId, failure))
        },
      }
    )
    for (;;) {
      const step = await answers.next()
      if (!step.done) {
        const said = step.value
        if (said.kind === "start")
          send({
            kind: "start",
            by: said.speaker.name,
            from: choice(ROOM[said.speaker.provider]).from,
            sources: passages.map((source) => ({
              ...where(source),
              text: null,
            })),
          })
        else send(said)
        continue
      }
      const { value } = step
      await Promise.all(resting)
      if (!value.by) {
        // Without a failure, it was the person who left.
        const last = value.failures.at(-1)
        if (!last) return
        send({ kind: "switched", note: last.message })
        return showFound(send)
      }
      const { by, text } = value
      if (wasResting.has(by.provider)) void wake(userId, "think", by.provider)
      const numbers = new Set(cited(text, (n) => known.has(n)))
      const sources = passages.filter(({ n }) => numbers.has(n))
      const saved = await keep(text, by.name, sources)
      send({ kind: "done", saved, text, sources })
      return
    }
  })
}

/** The numbers for a question, from the service that made those of the files. Without it, words still find a lot. */
async function vectorFor(userId: string, mark: string, text: string) {
  try {
    const embedder = (await embeddersOf(userId)).find(
      (item) => item.mark === mark
    )
    return embedder
      ? await embedQuestion(embedder.id, embedder.key, text, {
          timeoutMs: 8000,
        })
      : null
  } catch {
    return null
  }
}
