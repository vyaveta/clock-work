import "server-only"
import { ownLinksOnly } from "@/features/documents/lib/cite"
import {
  askAi,
  firstReply,
  speakersOf,
} from "@/features/documents/server/answer"
import { lines } from "@/features/documents/server/lines"
import type { AnswerLine } from "@/features/documents/types"
import { loadSetup } from "@/features/pika/server/setup"
import { overviewText, requestLine, ROOM } from "../lib/digest"
import type { Graph } from "../lib/graph"
import { pack } from "../lib/pieces"
import { askPrompt, readSearch, searchPrompt } from "../lib/prompt"
import { TALK_BACK, turnsOf } from "../lib/turns"
import type { Level } from "../types"
import { atHome } from "./home"
import * as library from "./library"
import { look, opened, placesText } from "./look"
import { notFound } from "./service"
import { ANSWER_WITHIN_MS, restingFor, tell, type Ais } from "./think"

/** A question about someone's code: finding the pieces it is about, and having their own AI answer from those. */

export type Question = {
  id: string
  question: string
  level: Level
  /** What is open on the page. "This" means that. */
  about: string | null
  /** It will be read out, so it is kept short. */
  aloud: boolean
}

/** Asks an AI how a programmer would call what is meant. Empty when that doesn't work out. */
async function otherWords(
  userId: string,
  ais: Ais,
  { graph, name, question }: { graph: Graph; name: string; question: string }
): Promise<string> {
  const { onFailure, noted } = restingFor(userId)
  try {
    const { said } = await firstReply(
      ais.speakers,
      (speaker, signal) =>
        askAi(
          userId,
          speaker,
          {
            instructions: searchPrompt(
              overviewText(graph, { name, room: 5000 })
            ),
            messages: [{ role: "user", content: question }],
            maxOutputTokens: 600,
          },
          signal
        ),
      (answer) => readSearch(answer) || null,
      { until: Date.now() + 9000, onFailure }
    )
    return said
  } catch {
    return ""
  } finally {
    await noted()
  }
}

export async function askAboutCode(
  userId: string,
  { id, question, level, about, aloud }: Question
): Promise<Response> {
  const until = Date.now() + ANSWER_WITHIN_MS
  const [setup, first] = await Promise.all([
    loadSetup(userId),
    atHome(userId, async (database) => {
      const codebase = await library.openGraph(database, userId, id)
      if (!codebase?.graph) throw notFound()
      const { graph, name } = codebase
      const talk = await library.readTalk(database, id, TALK_BACK)
      const open = opened(graph, about)
      const before = talk.findLast(({ who }) => who === "you")?.content
      return {
        graph,
        name,
        talk,
        open,
        found: await look(database, id, graph, {
          question,
          before,
          near: open.files,
        }),
      }
    }),
  ])
  const { graph, name, talk, open } = first
  const ais = speakersOf(setup)

  /** What was said is kept in the person's own database, or at least shown. */
  const keep = async (answer: string, by: string | null) => {
    try {
      await atHome(userId, (database) =>
        library.keepTalk(database, id, { question, answer, by })
      )
      return true
    } catch {
      return false
    }
  }

  return lines<AnswerLine>(
    "Answering about code",
    async (send, left) => {
      let { found } = first
      const showFound = async (why: "none" | "resting") => {
        const text = placesText(found)
        send({ kind: "found", why, sources: [] })
        const saved = text.length > 0 && (await keep(text, null))
        send({ kind: "done", saved, text, sources: [] })
      }
      if (!ais.speakers.length) return showFound(ais.why)

      if (found.isWeak) {
        const words = await otherWords(userId, ais, { graph, name, question })
        if (words && !left.aborted)
          found = await atHome(userId, (database) =>
            look(database, id, graph, {
              question: `${question} ${words}`,
              near: open.files,
            })
          ).catch(() => found)
      }
      /** What one of the services gets, which depends on how much it takes. */
      const known = new Map<string, { outline: string; code: string }>()
      const givenTo = (provider: keyof typeof ROOM) => {
        const before = known.get(provider)
        if (before) return before
        const room = ROOM[provider].ask
        const fitting = found.requests.map((index) =>
          requestLine(graph.requests[index])
        )
        const outline = `${overviewText(graph, { name, room: room * 0.2 })}${
          fitting.length
            ? `\nRequests that may have to do with the question, with what happens then:\n${fitting.join("\n")}\n`
            : ""
        }`
        const { text: code } = pack(
          found.scored,
          room - outline.length,
          found.files.length > 2 ? 0.5 : 1
        )
        known.set(provider, { outline, code })
        return { outline, code }
      }
      const answers = tell(
        userId,
        ais,
        ({ provider }) => ({
          instructions: askPrompt({
            name,
            level,
            language: setup.settings.language,
            ...givenTo(provider),
            open: open.called,
            aloud,
          }),
          messages: [
            ...turnsOf(talk, Math.min(6000, ROOM[provider].ask / 5)),
            { role: "user", content: question },
          ],
          maxOutputTokens: provider === "groq" ? 1500 : 3000,
        }),
        { left, until }
      )
      for (;;) {
        const step = await answers.next()
        if (!step.done) {
          const said = step.value
          send(
            said.kind === "start"
              ? {
                  kind: "start",
                  by: said.speaker.name,
                  from: "search",
                  sources: [],
                }
              : said
          )
          continue
        }
        const { value } = step
        if (!value.by) {
          // Without a reason, it was the person who left.
          if (!value.why) return
          send({ kind: "switched", note: value.why })
          return showFound("resting")
        }
        const { by } = value
        const { outline, code } = givenTo(by.provider)
        const text = ownLinksOnly(value.text, `${outline}${code}${question}`)
        const saved = await keep(text, by.name)
        send({ kind: "done", saved, text, sources: [] })
        return
      }
    },
    (message) => ({ kind: "failed", message })
  )
}
