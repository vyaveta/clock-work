/**
 * Making a round of questions out of the words someone has learned. Chance is passed in, so the same dice make the same
 * round.
 */
import type { Piece, Sentence, StudyCard, Word } from "../types"
import { NO_SPACES } from "./answers"
import {
  joined,
  soundsOf,
  syllablesOf,
  toneOf,
  withTone,
  type Tone,
} from "./pinyin"
import { phrasesOf, placeOf, tokensIn } from "./tokens"
import { glosses, heardAs } from "./word-list"

export const FOCUSES = [
  "mix",
  "listening",
  "speaking",
  "tones",
  "sentences",
] as const
export type Focus = (typeof FOCUSES)[number]

/** Something to choose from, one of which is right. */
type Choice<T> = { options: T[]; right: number }

export type Question = { card: StudyCard } & (
  | ({ kind: "meaning" } & Choice<string>)
  | ({ kind: "word" } & Choice<Word>)
  /** It is only heard. What does it mean? */
  | ({ kind: "hear" } & Choice<string>)
  /** It is only heard, and has to be written. `twins` sound just the same. */
  | { kind: "type"; twins: Word[] }
  | ({ kind: "tones" } & Choice<string>)
  /** A sentence in which the word is missing. */
  | ({ kind: "gap"; sentence: Sentence } & Choice<Word>)
  /** The words of a sentence, to put in order. */
  | { kind: "build"; sentence: Sentence; tiles: Tile[]; order: number[] }
  /** Said aloud: the word, or a sentence with it. */
  | { kind: "say"; sentence?: Sentence }
)
export type Kind = Question["kind"]
export type Tile = {
  text: string
  pieces: Piece[]
  /** Somebody saying it: one sound, or one for each syllable. */
  urls?: string[]
}

const KINDS: Record<Focus, Kind[]> = {
  mix: ["meaning", "hear", "word", "tones", "gap", "type", "build", "say"],
  listening: ["hear", "type"],
  speaking: ["say"],
  tones: ["tones"],
  sentences: ["gap", "build"],
}
/** Kinds that need sound, or a microphone. */
export const LISTENING: Kind[] = ["hear", "type"]
export const SPEAKING: Kind[] = ["say"]

/** Fewer words than this make no round. */
export const LEAST = 4
const OPTIONS = 4

type Random = () => number

export function shuffled<T>(list: T[], random: Random): T[] {
  const mixed = [...list]
  for (let at = mixed.length - 1; at > 0; at--) {
    const other = Math.floor(random() * (at + 1))
    ;[mixed[at], mixed[other]] = [mixed[other], mixed[at]]
  }
  return mixed
}

/** Two words that could both be the answer. */
function alike(a: Word, b: Word) {
  if (a.text === b.text || a.text === b.other) return true
  const mine = new Set(a.meanings.flatMap(glosses))
  return b.meanings.flatMap(glosses).some((meaning) => mine.has(meaning))
}

/**
 * Wrong answers that could be right: words of the same kind that mean something else. `seen`: it is the words that are
 * shown. Then the right one mustn't be the only one that says how it is read.
 */
export function wrongFor(
  word: Word,
  pool: Word[],
  random: Random,
  seen = false
): Word[] {
  const found: Word[] = []
  const same = (other: Word) => other.kinds[0] === word.kinds[0]
  const read = (other: Word) => Boolean(other.reading) === Boolean(word.reading)
  const mixed = shuffled(pool, random)
  const alikes = seen ? mixed.filter(read) : []
  for (const other of [
    ...alikes.filter(same),
    ...alikes,
    ...mixed.filter(same),
    ...mixed,
  ]) {
    if (found.length === OPTIONS - 1) break
    if (!other.meanings.length || alike(word, other)) continue
    if (found.some((one) => alike(one, other))) continue
    found.push(other)
  }
  return found
}

function choice<T>(right: T, wrong: T[], random: Random): Choice<T> {
  const options = shuffled([right, ...wrong], random)
  return { options, right: options.indexOf(right) }
}

/** The same sounds with other tones. One syllable is asked with all four. */
export function toneChoice(
  reading: string,
  random: Random
): Choice<string> | null {
  const syllables = syllablesOf(reading)
  const tones = syllables.map(toneOf)
  const toned = tones.flatMap((tone, at) => (tone < 5 ? at : []))
  if (!toned.length || syllables.length > 4) return null
  const write = (list: Tone[]) =>
    joined(syllables.map((one, at) => withTone(one, list[at])).join(" "))
  if (syllables.length === 1)
    return {
      options: ([1, 2, 3, 4] as const).map((tone) => write([tone])),
      right: tones[0] - 1,
    }
  const right = write(tones)
  const wrong = new Set<string>()
  for (let tries = 0; tries < 50 && wrong.size < OPTIONS - 1; tries++) {
    const at = toned[Math.floor(random() * toned.length)]
    const next = [...tones]
    next[at] = (((next[at] - 1 + 1 + Math.floor(random() * 3)) % 4) + 1) as Tone
    // Two of them differ in more than one place, so the odd one out isn't the answer.
    if (wrong.size === 1 && toned.length > 1) {
      const other = toned[(toned.indexOf(at) + 1) % toned.length]
      next[other] = ((next[other] % 4) + 1) as Tone
    }
    const written = write(next)
    if (written !== right) wrong.add(written)
  }
  return wrong.size > 1 ? choice(right, [...wrong], random) : null
}

/** The words of a sentence, each with its readings. Of a Japanese one, its phrases. */
export function tilesOf(sentence: Sentence, speech: string): Tile[] {
  const pieces = sentence.pieces ?? [[sentence.text]]
  let at = 0
  const placed = pieces.map((piece): { piece: Piece; from: number } => {
    const from = at
    at += piece[0].length
    return { piece, from }
  })
  const tokens = tokensIn(sentence, speech)
  return (speech.startsWith("ja") ? phrasesOf(tokens) : tokens)
    .filter(({ word }) => word)
    .map(({ text, start }) => {
      const end = start + text.length
      const inside = placed.filter(
        ({ piece, from }) =>
          piece[1] && from >= start && from + piece[0].length <= end
      )
      const covered = inside.reduce(
        (sum, { piece }) => sum + piece[0].length,
        0
      )
      return {
        text,
        pieces:
          covered === text.length
            ? inside.map(({ piece }) => piece)
            : ([[text]] as Piece[]),
      }
    })
}

/** What the recording of a tile is kept by. 得 is another word as "de" than as "děi". */
export const soundKey = ({ text, pieces }: Tile) =>
  [text, ...soundsOf(pieces)].join(" ")

/** How to say some tiles in a row: a text for a voice, and their recordings for when there is none. */
export function spoken(tiles: Tile[]) {
  const spaced = !tiles.some(({ text }) => NO_SPACES.test(text))
  return {
    text: tiles.map(({ text }) => text).join(spaced ? " " : ""),
    recording: tiles.every(({ urls }) => urls)
      ? { urls: tiles.flatMap(({ urls = [] }) => urls) }
      : null,
  }
}

/** Short enough to put together, and long enough to be a question. */
const buildable = (tiles: Tile[]) => tiles.length >= 3 && tiles.length <= 8

/** Short enough to be said in one breath. */
const sayable = (sentence: Sentence, speech: string) => {
  const words = tilesOf(sentence, speech).length
  return words > 1 && words <= 7
}

export type Setting = {
  /** Other words of the language, for wrong answers beside those that are asked. */
  others: Word[]
  /** Words that sound the same as one that is asked. */
  twins: Word[]
  /** Recordings of the words in the examples, by `soundKey`. */
  sounds: Record<string, string[]>
  /** The language as the browser knows it. */
  speech: string
  mandarin: boolean
  /** The device has a voice for it. */
  speaks: boolean
  /** Something here can hear them. */
  hears: boolean
  focus: Focus
  random: Random
  count?: number
}

/** One question of a kind about a word. Null when it can't be asked. */
function ask(
  kind: Kind,
  card: StudyCard,
  { others, twins, sounds, speech, mandarin, speaks, hears, random }: Setting
): Question | null {
  const { word, sentences = [], recording } = card
  const [meaning] = word.meanings
  const audible = speaks || Boolean(recording)
  const same = (one: Word) => heardAs(one) === heardAs(word)
  switch (kind) {
    case "meaning":
    case "hear": {
      if (kind === "hear" && !audible) return null
      // By ear, "she" is as right for "tā" as "he" is.
      const pool = kind === "hear" ? others.filter((one) => !same(one)) : others
      const wrong = wrongFor(word, pool, random).map((one) => one.meanings[0])
      return meaning && wrong.length >= 2
        ? { kind, card, ...choice(meaning, wrong, random) }
        : null
    }
    case "word": {
      const wrong = wrongFor(word, others, random, true)
      return meaning && wrong.length >= 2
        ? { kind, card, ...choice(word, wrong, random) }
        : null
    }
    case "type":
      return audible
        ? {
            kind,
            card,
            twins: twins.filter((one) => same(one) && one.text !== word.text),
          }
        : null
    case "tones": {
      const found = mandarin ? toneChoice(word.reading, random) : null
      return found && { kind, card, ...found }
    }
    case "gap": {
      const [sentence] = shuffled(
        sentences.filter(
          (one) =>
            placeOf(one, word.text, speech) >= 0 &&
            tilesOf(one, speech).length > 1
        ),
        random
      )
      const wrong = sentence ? wrongFor(word, others, random, true) : []
      return wrong.length >= 2
        ? { kind, card, sentence, ...choice(word, wrong, random) }
        : null
    }
    case "build": {
      for (const sentence of shuffled(sentences, random)) {
        const tiles = tilesOf(sentence, speech).map((tile) => {
          const own = tile.text.toLowerCase() === word.text.toLowerCase()
          const urls =
            sounds[soundKey(tile)] ?? (own ? recording?.urls : undefined)
          return urls ? { ...tile, urls } : tile
        })
        if (!sentence.translation || !buildable(tiles)) continue
        const right = tiles.map((_, index) => index)
        let order = shuffled(right, random)
        // Nothing to do otherwise.
        if (order.every((index, at) => index === at)) order = order.reverse()
        return { kind, card, sentence, tiles, order }
      }
      return null
    }
    case "say": {
      if (!hears) return null
      const [sentence] =
        (card.review?.stage ?? 0)
          ? shuffled(
              sentences.filter((one) => sayable(one, speech)),
              random
            )
          : []
      return { kind, card, ...(sentence ? { sentence } : {}) }
    }
  }
}

/**
 * A round of questions: every word once before any comes twice, and of every kind about as many. The first words are
 * asked for sure, so those that need it most go first.
 */
export function makeRound(cards: StudyCard[], given: Setting): Question[] {
  const { focus, random, count = 10 } = given
  if (cards.length < LEAST) return []
  // What was learned is known better than the same word in a list.
  const own = cards.map(({ word }) => word)
  const texts = new Set(own.map(({ text }) => text))
  const setting = {
    ...given,
    others: [...own, ...given.others.filter(({ text }) => !texts.has(text))],
  }
  const used = new Map<Kind, number>()
  const asked = new Set<string>()
  const round: Question[] = []
  // There can be more words than questions. The next round asks about others.
  const order = shuffled(cards, random)
  for (let pass = 0; pass < 2 && round.length < count; pass++)
    for (const card of order) {
      if (round.length === count) break
      const kinds = shuffled(KINDS[focus], random).sort(
        (a, b) => (used.get(a) ?? 0) - (used.get(b) ?? 0)
      )
      for (const kind of kinds) {
        const name = `${kind}:${card.word.text}`
        if (asked.has(name)) continue
        const question = ask(kind, card, setting)
        if (!question) continue
        asked.add(name)
        used.set(kind, (used.get(kind) ?? 0) + 1)
        round.push(question)
        break
      }
    }
  return apart(shuffled(round, random))
}

/** The same word isn't asked twice in a row: the second time goes where there are other words on both sides. */
function apart(round: Question[]): Question[] {
  const ordered = [...round]
  const textAt = (at: number) => ordered[at]?.card.word.text
  for (let at = 1; at < ordered.length; at++) {
    const text = textAt(at)
    if (text !== textAt(at - 1)) continue
    const [again] = ordered.splice(at, 1)
    const place = [...ordered.keys(), ordered.length].find(
      (index) => textAt(index) !== text && textAt(index - 1) !== text
    )
    ordered.splice(place ?? at, 0, again)
    // Another question is here now, which may be about the same word.
    if (place !== undefined && place > at) at--
  }
  return ordered
}

/** Whether tiles were put in the right order. Two of the same word can swap places. */
export const inOrder = (tiles: Tile[], placed: number[]) =>
  placed.length === tiles.length &&
  placed.every((index, at) => tiles[index].text === tiles[at].text)
