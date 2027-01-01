import "server-only"
import { randomUUID } from "node:crypto"
import {
  askAi,
  firstReply,
  speakersOf,
  type Speaker,
} from "@/features/documents/server/answer"
import { LEARNING_AI } from "@/features/learning/ai-providers"
import { LearningError } from "@/features/learning/server/errors"
import { loadSetup } from "@/features/pika/server/setup"
import { rest, wake } from "@/features/pika/server/state"
import {
  chatMessage,
  chatPrompt,
  readTurn,
  tellOf,
  titleOf,
  type Step,
} from "../lib/chat"
import type { Extra } from "../lib/shapes"
import { readersOf, type Choice } from "../lib/sight"
import { LIMITS } from "../options"
import type { Card, Chat, Message } from "../types"
import { atHome, moneyOverview } from "./home"
import * as library from "./library"
import { look } from "./see"
import { apply, readImage, type Opened, type Upload } from "./service"

/**
 * One turn of a chat with Pika: the picture is read, the AI answers, what it wants is checked, and then everything is
 * kept at once. It is the person's own AI that answers, and their own database that keeps it.
 */

/** An answer has to be there before the platform ends the request, with time left to save it. */
const ANSWER_WITHIN_MS = 48_000
/** The picture may take this much of it. */
const SEE_WITHIN_MS = 22_000
/** Messages that Pika remembers of the chat. */
const TALK_BACK = 12

const SOUNDS = ["audio/mp4", "audio/webm", "audio/ogg"]

export type Sent = {
  chat: string
  today: string
  time: string
  text: string
  image: Upload | null
  voice: (Upload & { seconds: number; wave: number[] }) | null
  /** The AI that was picked. Null: Pika's own order. */
  choice: Choice | null
}

export type Answered = {
  chat: Chat
  messages: Message[]
  /** Everything as it is now, because something may have been saved. */
  money: Opened
}

function readVoice({ type, data }: Upload) {
  const plain = type.split(";")[0]
  const bytes = Buffer.from(data, "base64")
  if (!SOUNDS.includes(plain) || !bytes.length)
    throw new LearningError("That voice message can't be kept.")
  if (bytes.length > LIMITS.voice)
    throw new LearningError("That voice message is too long.", 413)
  return { type: plain, bytes }
}

const modelName = ({ name, model }: Speaker) =>
  `${name} · ${model.split("/").at(-1)}`.slice(0, 60)

/** The one that was picked, and then the others in Pika's order. */
function inTurn(
  setup: Awaited<ReturnType<typeof loadSetup>>,
  choice: Choice | null
) {
  const { speakers, why, wasResting } = speakersOf(setup)
  const key = choice && setup.keys.find(({ id }) => id === choice.credentialId)
  const info = choice && LEARNING_AI[choice.provider]
  if (!choice) return { speakers, why, wasResting }
  if (!key || key.type !== info?.credentialType)
    throw new LearningError(
      "The key of the AI you picked isn't there any more. Pick another."
    )
  return {
    speakers: [
      { ...choice, name: info.label } satisfies Speaker,
      ...speakers.filter(({ provider }) => provider !== choice.provider),
    ],
    why,
    wasResting,
  }
}

const cardOf = (step: Step, at: number, payment?: string): Card =>
  step.kind === "payee"
    ? { kind: "payee", payee: step.payee }
    : step.kind === "save" && payment
      ? { kind: "saved", payment }
      : {
          kind: "offer",
          id: String(at),
          label: step.label,
          why: step.kind === "offer" ? step.why : "",
          change: step.change,
          state: "open",
        }

export async function send(userId: string, sent: Sent): Promise<Answered> {
  const started = Date.now()
  const until = started + ANSWER_WITHIN_MS
  const { today, time, text, choice } = sent
  const image = sent.image && { id: randomUUID(), ...readImage(sent.image) }
  const voice = sent.voice && { id: randomUUID(), ...readVoice(sent.voice) }

  const setup = await loadSetup(userId)
  const { speakers, why, wasResting } = inTurn(setup, choice)
  if (!speakers.length)
    throw why === "none"
      ? new LearningError(
          "Connect an AI first. Gemini and Groq have a free tier."
        )
      : new LearningError(
          "The AI you use has run out for now. Pika's settings show when it is back.",
          503
        )

  // The picture is read while the database wakes up. What the currency is, is known without opening it.
  const reading = image
    ? moneyOverview(userId).then(({ currency }) =>
        look(userId, image, {
          readers: readersOf(setup, choice),
          today,
          currency: currency ?? "INR",
          until: started + SEE_WITHIN_MS,
        })
      )
    : null
  // Waited for below. Until then a failure of the database comes first.
  reading?.catch(() => undefined)
  const { ledger, before, currency } = await atHome(
    userId,
    // Closed again while the AI thinks.
    async (database, currency) => ({
      ledger: await library.readLedger(database, userId),
      before: await library.readMessages(
        database,
        userId,
        sent.chat,
        TALK_BACK
      ),
      currency,
    })
  )
  const sight = await reading
  const seen = sight?.seen ?? null
  const picture = image && { file: image.id, seen }
  const told = tellOf(
    ledger,
    before,
    text,
    picture && seen ? { file: picture.file, seen } : null
  )
  const instructions = chatPrompt({ today, time, currency })
  const message = chatMessage(text, {
    ledger,
    told,
    before,
    picture,
    today,
    currency,
  })

  const resting: Promise<void>[] = []
  const {
    by,
    said: turn,
    note,
  } = await firstReply(
    speakers,
    (speaker, signal) =>
      askAi(
        userId,
        speaker,
        {
          instructions,
          messages: [{ role: "user", content: message }],
          maxOutputTokens: speaker.provider === "groq" ? 1500 : 3000,
        },
        signal
      ),
    (answer) =>
      readTurn(answer, {
        ledger,
        told,
        said: text,
        before,
        picture,
        today,
        currency,
      }),
    {
      until,
      onFailure: ({ provider, credentialId }, failure) => {
        resting.push(rest(userId, "think", provider, credentialId, failure))
      },
    }
  ).finally(() => Promise.all(resting))
  if (wasResting.has(by.provider)) void wake(userId, "think", by.provider)

  return atHome(userId, async (database) => {
    const notes = [note, sight?.problem]
    const kept = await database.together(async () => {
      if (image) await library.insertFile(database, userId, image)
      if (voice) await library.insertFile(database, userId, voice)
      const cards: Card[] = []
      for (const [at, step] of turn.steps.entries()) {
        if (step.kind !== "save") {
          cards.push(cardOf(step, at))
          continue
        }
        // One that can't be saved takes nothing else with it.
        await database.query("SAVEPOINT payment")
        try {
          const { payment } = await apply(database, userId, step.change)
          cards.push(cardOf(step, at, payment ?? undefined))
        } catch (error) {
          await database.query("ROLLBACK TO SAVEPOINT payment")
          notes.push(
            library.isTaken(error)
              ? "That transfer was saved a moment ago already."
              : "I couldn't save that payment. Try it with the card."
          )
          if (!library.isTaken(error)) cards.push(cardOf(step, at))
        }
      }
      const said: Extra = {
        ...(picture ? { image: picture } : {}),
        ...(voice && sent.voice
          ? {
              voice: {
                file: voice.id,
                seconds: sent.voice.seconds,
                wave: sent.voice.wave,
              },
            }
          : {}),
      }
      const answer: Extra = {
        by: modelName(by),
        ...(notes.some(Boolean)
          ? { note: notes.filter(Boolean).join(" ").slice(0, 300) }
          : {}),
        ...(cards.length ? { cards } : {}),
      }
      return library.keepTurn(
        database,
        userId,
        { id: sent.chat, title: titleOf(text, Boolean(image)) },
        [
          { who: "you", text, extra: said },
          { who: "pika", text: turn.say, extra: answer },
        ]
      )
    })
    if (!kept)
      throw new LearningError("That chat isn't there. Start a new one.", 404)
    return {
      ...kept,
      money: { ...(await library.readLedger(database, userId)), currency },
    }
  })
}

/** Reads a screenshot for the form, without a chat and without keeping anything. */
export async function readScreenshot(
  userId: string,
  {
    image,
    today,
    choice,
  }: { image: Upload; today: string; choice: Choice | null }
) {
  const picture = readImage(image)
  const [setup, { currency }] = await Promise.all([
    loadSetup(userId),
    moneyOverview(userId),
  ])
  const { seen, problem } = await look(userId, picture, {
    readers: readersOf(setup, choice),
    today,
    currency: currency ?? "INR",
    until: Date.now() + ANSWER_WITHIN_MS,
  })
  if (!seen) throw new LearningError(problem, 502)
  return { seen }
}
