import "server-only"
import type { Database } from "@/features/databases/server/postgres"
import { withoutCites } from "../lib/cite"
import { SHORT_FILE, type From } from "../lib/prompt"
import {
  isAboutAll,
  needsContext,
  pagesIn,
  sectionsIn,
  subjectOf,
  termsOf,
  wordsIn,
} from "../lib/question"
import {
  byWords,
  choose,
  clearest,
  fuse,
  keyOf,
  sizeOf,
  spread,
  under,
  type Place,
  type Spot,
} from "../lib/rank"
import type { Aim, LearningFile, Message, Source } from "../types"
import { matching, nearest, spotsOf, textsOf } from "./library"

/** Finding what a question is about in someone's files, before any AI is asked to answer it. */

/** What was talked about just before: the last question, with the one before that while it makes no sense alone either. */
export function talkedAbout(history: Message[]): string {
  const asked: string[] = []
  for (const { who, text } of history.toReversed()) {
    if (who !== "you") continue
    asked.unshift(text)
    if (!needsContext(text) || asked.length === 3) break
  }
  const last = history.at(-1)
  // "Shall I go into the deposit?" - "Yes, please."
  const offer =
    last?.who === "pika"
      ? (/[^.!?\n]+\?\s*$/.exec(withoutCites(last.text))?.[0] ?? "")
      : ""
  return [...asked, offer.trim()].filter(Boolean).join("\n").slice(-3000)
}

/** A file whose name is in the question: "what does the lease say about pets?" */
const isNamed = (question: string[], name: string) =>
  wordsIn(name.replace(/\.\w+$/, "").replace(/[_-]+/g, " ")).some(
    (word) => word.length > 3 && question.includes(word)
  )

export type Search = {
  question: string
  aim: Aim | null
  history: Message[]
  files: LearningFile[]
  /** Open connections, each with the files that are in it. */
  databases: { database: Database; files: string[] }[]
  /** The numbers for a text, from the service that made those of these files. Null when it can't be asked. */
  embed: (mark: string, text: string) => Promise<number[] | null>
}

const BEST = 4

/** Picks the passages for an AI that takes this much at once. */
export type Choice = (room: { whole: number; part: number }) => {
  spots: Spot[]
  from: From
}

export async function search({
  question,
  aim,
  history,
  files,
  databases,
  embed,
}: Search): Promise<{
  choice: Choice
  /** What fits best, for when no AI answers. */
  best: Place[]
  spots: Spot[]
}> {
  const spots = (
    await Promise.all(
      databases.map(({ database, files }) => spotsOf(database, files))
    )
  ).flat()
  const total = sizeOf(spots)
  const isShort = (room: { whole: number; part: number }) =>
    total <= Math.min(room.whole, Math.max(room.part, SHORT_FILE))

  const pages = pagesIn(question)
  const named = files.map((file) => ({
    file,
    sections: aim ? [] : sectionsIn(question, file.sections),
  }))
  const asked = aim
    ? []
    : spots.filter((spot) => {
        const { file, sections } = named.find(
          ({ file }) => file.id === spot.file
        )!
        return (
          pages.some(
            // Where pages were worked out, the one they mean can be the one before or after.
            (page) => Math.abs(page - spot.page) <= (file.guessed ? 1 : 0)
          ) ||
          sections.some((section) =>
            under(
              spots.filter((other) => other.file === file.id),
              file.sections,
              section
            ).includes(spot)
          )
        )
      })

  if (aim || (!asked.length && isAboutAll(question)))
    return {
      best: [],
      spots,
      choice: (room) => {
        const chosen = spread(spots, room.whole)
        return { spots: chosen, from: chosen === spots ? "all" : "spread" }
      },
    }

  // With a page or a chapter in it, a question says itself what it is about.
  const before = asked.length ? "" : talkedAbout(history)
  const goesOn = before !== "" && needsContext(question)
  const titles = new Set(
    named.flatMap(({ sections }) =>
      sections.flatMap(({ title }) => wordsIn(title))
    )
  )
  const subject = subjectOf(question).filter(
    (word) =>
      !titles.has(word) && !(pages.length && pages.includes(Number(word)))
  )

  // "Explain chapter 3": all of that chapter, and nothing else.
  if (asked.length && !subject.length)
    return {
      best: asked.slice(0, BEST),
      spots,
      choice: (room) => ({ spots: spread(asked, room.whole), from: "search" }),
    }

  const marks = new Map<string, string[]>()
  for (const { id, embedder, embedded } of files)
    if (embedder && embedded)
      marks.set(embedder, [...(marks.get(embedder) ?? []), id])
  // What was talked about before helps a question that goes on from there. Else it only decides between equals.
  const terms = [
    ...subject.map((word) => ({ word, counts: 1 })),
    ...subjectOf(before)
      .filter((word) => !subject.includes(word))
      .map((word) => ({ word, counts: goesOn ? 0.6 : 0.2 })),
  ]
    .slice(0, 24)
    .flatMap(({ word, counts }) =>
      termsOf([word]).map((term) => ({ ...term, counts }))
    )
  const [hits, ...near] = await Promise.all([
    Promise.all(
      databases.map(({ database, files }) => matching(database, files, terms))
    ),
    ...[...marks].map(async ([mark, ids]) => {
      const vector = await embed(
        mark,
        goesOn ? `${before}\n${question}` : question
      )
      if (!vector) return []
      const lists = await Promise.all(
        databases.map(({ database, files }) =>
          nearest(
            database,
            files.filter((file) => ids.includes(file)),
            vector,
            20
          )
        )
      )
      return lists
    }),
  ])
  const words = wordsIn(question)
  const meant = files.filter(({ name }) => isNamed(words, name))
  const first = (place: Place) =>
    asked.some((spot) => keyOf(spot) === keyOf(place)) ||
    meant.some(({ id }) => id === place.file)
  const all = fuse(
    byWords(
      hits
        .flat()
        .filter(
          ({ found }) =>
            goesOn || found.some((word) => terms[word - 1].counts === 1)
        ),
      { passages: spots.length, counts: terms.map(({ counts }) => counts) }
    ),
    near.flat()
  )
  const wanted = new Set(
    asked.length || (meant.length && meant.length < files.length)
      ? all.filter(first)
      : []
  )
  const ranked = [...wanted, ...all.filter((place) => !wanted.has(place))]

  return {
    best: clearest(wanted.size ? [...wanted] : all, BEST),
    spots,
    choice: (room) => {
      if (isShort(room)) return { spots, from: "all" }
      if (!ranked.length && !asked.length)
        // Nothing fits. A look at the file still lets an AI say what it is about instead.
        return { spots: spread(spots, room.part), from: "spread" }
      return {
        spots: choose(spots, {
          // A page or two. A long chapter only gives its best parts, which are ranked first.
          asked: asked.length <= 6 ? asked : [],
          ranked,
          room: room.part,
        }),
        from: "search",
      }
    },
  }
}

/** The passages themselves, numbered, for whichever of these places were chosen. */
export async function read(
  databases: Search["databases"],
  files: LearningFile[],
  spots: Spot[]
): Promise<(Source & { text: string })[]> {
  const texts = new Map<string, string>()
  for (const { database, files } of databases)
    for (const [key, text] of await textsOf(
      database,
      spots.filter(({ file }) => files.includes(file))
    ))
      texts.set(key, text)
  return spots.flatMap((spot, index) => {
    const text = texts.get(keyOf(spot))
    const file = files.find(({ id }) => id === spot.file)
    return text && file
      ? [
          {
            n: index + 1,
            file: file.id,
            name: file.name,
            page: spot.page,
            guessed: file.guessed,
            heading: spot.heading,
            position: spot.position,
            text,
          },
        ]
      : []
  })
}
