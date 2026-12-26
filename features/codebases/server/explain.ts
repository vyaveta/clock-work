import "server-only"
import { ownLinksOnly } from "@/features/documents/lib/cite"
import {
  askAi,
  firstReply,
  type Speaker,
} from "@/features/documents/server/answer"
import { lines } from "@/features/documents/server/lines"
import { LearningError } from "@/features/learning/server/errors"
import { loadSetup } from "@/features/pika/server/setup"
import {
  hasCode,
  isLittle,
  overviewText,
  ROOM,
  textFor,
  textsOf,
  wantedFiles,
} from "../lib/digest"
import { parseDrawn, parseOverview } from "../lib/overview"
import { arrowsOf, mainFiles, partsOf } from "../lib/parts"
import { drawPrompt, explainPrompt, overviewPrompt } from "../lib/prompt"
import { keyOf, madeOf, targetOf } from "../lib/targets"
import type { ExplainLine, Level, Note } from "../types"
import { atHome } from "./home"
import * as library from "./library"
import { notFound } from "./service"
import { aisOf, ANSWER_WITHIN_MS, awake, restingFor, tell } from "./think"

/** Has something explained by the person's own AI, and keeps what it said in their own database. */

/** What is read of one file. More than this never fits into a request. */
const MOST_READ = 150_000

/** Groq counts what may come back against its limit for a minute, also when less does. */
const answerRoom = ({ provider }: Speaker) =>
  provider === "groq" ? 1500 : 4000

/** False when it couldn't be kept. It is still shown then. */
async function keep(userId: string, id: string, note: Note): Promise<boolean> {
  try {
    await atHome(userId, (database) => library.saveNote(database, id, note))
    return true
  } catch {
    return false
  }
}

/** Explains a box, a function, a request or a table, word by word. */
export async function explain(
  userId: string,
  { id, target: key, level }: { id: string; target: string; level: Level }
): Promise<Response> {
  const until = Date.now() + ANSWER_WITHIN_MS
  const target = targetOf(key)
  if (!target || target.kind === "overview")
    throw new LearningError("There is nothing to explain there.")
  const [setup, found] = await Promise.all([
    loadSetup(userId),
    atHome(userId, async (database) => {
      const codebase = await library.openGraph(database, userId, id)
      if (!codebase?.graph) throw notFound()
      const { graph, name } = codebase
      const made = madeOf(graph, target)
      if (made === null)
        throw new LearningError("That isn't in the code any more.", 404)
      const paths = wantedFiles(graph, target).map(
        (file) => graph.files[file].path
      )
      const files = await library.readFiles(database, id, paths, MOST_READ)
      return { graph, name, made, files }
    }),
  ])
  const ais = aisOf(setup)
  const { graph, name, made, files } = found
  const textOf = ({ provider }: Speaker) =>
    textFor(graph, target, { name, files, room: ROOM[provider].explain })

  return lines<ExplainLine>(
    "Explaining code",
    async (send, left) => {
      const answers = tell(
        userId,
        ais,
        (speaker) => ({
          instructions: explainPrompt({
            target,
            level,
            language: setup.settings.language,
          }),
          messages: [{ role: "user", content: textOf(speaker) }],
          maxOutputTokens: answerRoom(speaker),
        }),
        { left, until }
      )
      for (;;) {
        const step = await answers.next()
        if (!step.done) {
          const said = step.value
          send(
            said.kind === "start"
              ? { kind: "start", by: said.speaker.name }
              : said
          )
          continue
        }
        const { value } = step
        // It was stopped. Half an explanation isn't worth keeping.
        if (left.aborted) return
        if (!value.by) {
          if (value.why) send({ kind: "failed", message: value.why })
          return
        }
        const note: Note = {
          target: keyOf(target),
          level,
          madeOf: made,
          by: value.by.name,
          body: {
            kind: "text",
            text: ownLinksOnly(value.text, textOf(value.by)),
          },
        }
        send({ kind: "done", note, saved: await keep(userId, id, note) })
        return
      }
    },
    (message) => ({ kind: "failed", message })
  )
}

/** Texts as an AI gets them, as many as there is room for. */
const written = (files: { path: string; content: string }[], room: number) => {
  let left = room
  return files
    .flatMap(({ path, content }) => {
      if (left < 200) return []
      const text = content.slice(0, left).toWellFormed()
      left -= text.length + path.length
      return `<text path=${JSON.stringify(path)}>\n${text}\n</text>`
    })
    .join("\n\n")
}

/** Names the boxes of the map and says what the whole is about. With only a readme, the AI draws what that says. */
export async function explainAll(
  userId: string,
  { id, level }: { id: string; level: Level }
): Promise<{ note: Note; saved: boolean; switched: string }> {
  const until = Date.now() + ANSWER_WITHIN_MS
  const [setup, found] = await Promise.all([
    loadSetup(userId),
    atHome(userId, async (database) => {
      const codebase = await library.openGraph(database, userId, id)
      if (!codebase?.graph) throw notFound()
      const { graph, name } = codebase
      const parts = partsOf(graph)
      const texts = textsOf(graph).map((file) => graph.files[file].path)
      const main = hasCode(graph)
        ? parts.flatMap((part) =>
            mainFiles(graph, part, 16).map((file) => graph.files[file].path)
          )
        : []
      return {
        graph,
        name,
        parts,
        texts: await library.readFiles(database, id, texts, MOST_READ),
        // Of more than a little code, only the names of what is in it are sent.
        main: await library.readFiles(
          database,
          id,
          main,
          isLittle(graph) ? MOST_READ : 0
        ),
      }
    }),
  ])
  const ais = aisOf(setup)
  const { graph, name, parts, texts, main } = found
  const isCode = hasCode(graph)
  const names = new Map(
    main.map(({ path, facts }) => [
      path,
      facts.items
        .filter(({ shared, kind }) => shared && kind !== "method")
        .map(({ name }) => name),
    ])
  )
  const asked = {
    ids: parts.map(({ id }) => id),
    paths: new Set(graph.files.map(({ path }) => path)),
    arrows: new Set(
      arrowsOf(graph, parts).map(({ from, to }) => `${from} ${to}`)
    ),
  }
  const { onFailure, noted } = restingFor(userId)
  try {
    const { by, said, note } = await firstReply(
      ais.speakers,
      (speaker, signal) => {
        const room = ROOM[speaker.provider].overview
        const { language } = setup.settings
        return askAi(
          userId,
          speaker,
          {
            instructions: isCode
              ? overviewPrompt({ level, language })
              : drawPrompt({ level, language }),
            messages: [
              {
                role: "user",
                content: isCode
                  ? overviewText(graph, {
                      name,
                      parts,
                      names,
                      readme: texts[0]?.content,
                      files: isLittle(graph) ? main : [],
                      room,
                    })
                  : written(texts, room),
              },
            ],
            maxOutputTokens: answerRoom(speaker) + 500,
          },
          signal
        )
      },
      (answer) => (isCode ? parseOverview(answer, asked) : parseDrawn(answer)),
      { until, onFailure }
    )
    awake(userId, ais, by)
    const own: Note = {
      target: "overview",
      level,
      madeOf: madeOf(graph, { kind: "overview" })!,
      by: by.name,
      body: { kind: "overview", overview: said },
    }
    return { note: own, saved: await keep(userId, id, own), switched: note }
  } finally {
    await noted()
  }
}
