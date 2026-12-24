/**
 * Reading an entry of FreeDictionaryAPI.com, which is Wiktionary as data. It lists everything a word ever meant, so
 * this picks what someone learning it needs: a few plain meanings, how it is said, and its gender.
 */
import type { Gender, Word } from "../types"

type Sense = {
  definition?: string
  tags?: string[]
  subsenses?: Sense[]
}
type Entry = {
  language?: { code?: string }
  partOfSpeech?: string
  pronunciations?: { type?: string; text?: string; tags?: string[] }[]
  forms?: { word?: string; tags?: string[] }[]
  senses?: Sense[]
}
export type Dictionary = {
  word?: string
  entries?: Entry[]
  source?: { url?: string }
}

/** Kinds of entries that are no words to learn. */
const NO_WORD =
  /character|letter|punctuation|symbol|syllable|name|proper noun|prefix|suffix|infix|combining|romanization|logogram|ligature|diacritical/i

/** Meanings that would only be in the way, or that nobody should be taught by chance. */
const UNWANTED =
  /^(obsolete|archaic|historical|rare|dated|poetic|literary|dialectal|regional|vulgar|offensive|derogatory|ethnic slur|slur|pejorative|slang|nonstandard|misspelling|no-gloss|Internet|heraldry|nautical|chess|music|mathematics)$/i
const NEVER = /^(vulgar|offensive|derogatory|ethnic slur|slur|pejorative)$/i

const KINDS: [RegExp, string][] = [
  [/^(adj|adjective)/i, "adjective"],
  [/^adjectival noun/i, "adjective"],
  [/^adnominal/i, "adjective"],
  [/^adv/i, "adverb"],
  [/^(verb|auxiliary)/i, "verb"],
  [/^noun|^counter|^classifier/i, "noun"],
  [/^pron/i, "pronoun"],
  [/^num/i, "number"],
  [/^(preposition|postposition|circumposition|ambiposition)/i, "preposition"],
  [/^conj/i, "conjunction"],
  [/^(interj|intj)/i, "interjection"],
  [/^(det|article)/i, "determiner"],
  [/^particle/i, "particle"],
  [/^(phrase|prep.*phrase|proverb|idiom|contraction)/i, "phrase"],
]

export const kindOf = (partOfSpeech = "") =>
  KINDS.find(([pattern]) => pattern.test(partOfSpeech))?.[1] ??
  partOfSpeech.toLowerCase()

/** "third-person singular of ser": a form, whose word is the one to learn. */
const isForm = ({ tags = [], definition = "" }: Sense) =>
  tags.some((tag) => /^(form of|alt of|alternative form)$/i.test(tag)) ||
  /^(?:\([^)]*\)\s*)?(inflection|allomorph|contraction|determinative|topic-marked|(first|second|third|fourth)[-/ ]person|masculine|feminine|neuter|nominative|genitive|dative|accusative|ablative|locative|instrumental|vocative|singular|plural|present|past|imperative|infinitive|participle|gerund|comparative|superlative|diminutive|alternative|obsolete|misspelling|romanization|apocopic|strong|weak|construct|inalienable|short|conjunctive|adverbial|conditional|subjunctive|perfective|imperfective|verbal)\b.{0,90}\bof\b/i.test(
    definition
  )

/** What a form means by itself, where it says so: "accusative of yo: me". */
const glossOf = ({ definition = "" }: Sense) =>
  /\bof\b[^:;]*[:;]\s*([^:;(]{2,60})/.exec(definition)?.[1].trim() ??
  /[“"]([^”"]{1,60})[”"]/.exec(definition)?.[1].replace(/^\([^)]*\)\s*/, "") ??
  null

/** Letters, and the notes of the scale, which are the first meaning of many a small word. */
const LETTER_OR_NOTE =
  /\bletter\b|\bGreek\)|\bnotes?\b.*\bscale\b|\b(musical|third|sixth|first|second|fourth|fifth|seventh) note\b|^\S{1,3} \((musical )?note\)|\bthe note\b/i

/** Says how a word is used, not what it means. */
const EXPLAINS =
  /^(\w+ly )?(used|indicat\w+|express\w*|forms?|marks?|marker|introduc\w+|describ\w+|denot\w+|emphasi[sz]\w+|substitut\w+|refers?|an? (generic|verbal|reflexive|vocative|emphatic|interrogative|marker|word|suffix|prefix|particle)|the (plural|singular|indefinite|definite|masculine|feminine|neuter|form)|((first|second|third)[- ]person|masculine|feminine|neuter|definite|indefinite|plural|singular|generic|impersonal|vocative|emphatic|interrogative)\b.*\b(article|pronoun|particle|case))\b/i

/** The part of a definition that is a translation: "first-person singular pronoun; I" is "I". */
function meaningIn(definition: string): string {
  const parts = definition.split(/[;:]\s+/)
  const plain = parts.filter((part) => !EXPLAINS.test(part.trim()))
  return plain.length && plain.length < parts.length
    ? plain.join("; ")
    : definition
}

/** The word a form belongs to: "third-person singular present indicative of ser". */
function baseOf({ definition = "" }: Sense, code?: string): string | null {
  const [, after] =
    /\bof\s+(?:the\s+(?:verb|noun|adjective)\s+)?([^\s(),:;“”"]+)/.exec(
      definition.replace(/^.*\bof\b(?=.*\bof\b)/, "")
    ) ?? []
  return after && /^\p{L}/u.test(after) ? unmarked(after, code) : null
}

/** Marks that dictionaries put on the letters of a language, and nobody else does: long vowels, stress and melody. */
const MARKS: Record<string, RegExp> = {
  sh: /(?<=[aeiourаеиоур])[\u0300\u0301\u0302\u0304\u030f\u0311]+/giu,
  sl: /(?<=[aeiour])[\u0300\u0301\u0302\u0304\u030f\u0311\u0323\u0331]+/gi,
  lt: /[\u0300\u0301\u0303]/g,
  la: /[\u0304\u0306]/g,
  ang: /[\u0304\u0307]/g,
}

/** A word as it is really written: without the stress of Russian, and the vowels of Arabic and Hebrew. */
export function unmarked(text: string, code = ""): string {
  const marks =
    MARKS[code] ??
    (/[\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text)
      ? /[\u0300\u0301\u0591-\u05bd\u05bf-\u05c7\u064b-\u0652\u0670]/g
      : null)
  return marks
    ? text.normalize("NFD").replace(marks, "").normalize("NFC")
    : text
}

/** A definition as short as it can be learned: without the brackets that explain usage. */
export function shorten(definition: string): string {
  let text = meaningIn(definition)
    // "[with accusative ‘person’]", and what Chinese counts it with.
    .replace(/\s*\[[^\]]*\]|\s*\(Classifiers?:[^)]*\)/g, "")
    .replace(/^\s*\((?:[^()]|\([^()]*\))*\)\s*/, "")
    .replace(/\s+/g, " ")
    .trim()
  // A long explanation after the meaning itself.
  for (const [end, least] of [
    [/\s*[:;]\s/, 3],
    [/\s*\((?=[^)]{25,}\))/, 2],
    [/\.\s/, 12],
  ] as const) {
    if (text.length <= 60) break
    const at = text.search(end)
    if (at >= least) text = text.slice(0, at)
  }
  if (text.length > 90) {
    const cut = text.slice(0, 88)
    text = `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,;(]+$/, "")} …`
  }
  return text.replace(/[\s.,;:]+$/, (end) => (end.includes("…") ? end : ""))
}

/** What Chinese counts a word with, as in "foreigner (Classifier: 個／个 m; 位 m)", in simplified characters. */
const measuresIn = ({ senses = [] }: Entry) =>
  /\(Classifiers?:([^)]*)\)/
    .exec(senses.map(({ definition }) => definition).join(" "))?.[1]
    .split(";")
    .flatMap((one) => one.match(/\p{Script=Han}+(?!.*\p{Script=Han})/u) ?? [])
    .slice(0, 2)

const GENDERS: Gender[] = ["masculine", "feminine", "neuter", "common"]

function genderOf(entry: Entry): Gender | undefined {
  const tags = [
    ...(entry.forms ?? [])
      .filter(({ tags = [] }) => tags.includes("canonical"))
      .flatMap(({ tags = [] }) => tags),
    ...(entry.senses?.[0]?.tags ?? []),
  ].map((tag) => tag.toLowerCase())
  const found = GENDERS.filter((gender) => tags.includes(gender))
  // Both: it goes by the person that is meant.
  return found.length === 1 ? found[0] : undefined
}

/** The dictionary writes sounds as scholars do. These are the letters a phrase book uses. */
const FRIENDLY: [RegExp, [string, string][]][] = [
  [
    /\p{Script=Cyrillic}/u,
    [
      ["šč", "shch"],
      ["š", "sh"],
      ["č", "ch"],
      ["ž", "zh"],
      ["x", "kh"],
      ["c", "ts"],
      ["j", "y"],
      ["ʹ", "'"],
      ["ʺ", ""],
    ],
  ],
  [
    /\p{Script=Arabic}/u,
    [
      ["š", "sh"],
      ["ḵ", "kh"],
      ["ḡ", "gh"],
      ["ṯ", "th"],
      ["ḏ", "dh"],
      ["ʔ", "'"],
      ["ʕ", "‘"],
      // Persian and Urdu.
      ["x", "kh"],
      ["č", "ch"],
      ["ž", "zh"],
    ],
  ],
]

const friendly = (reading: string, text: string) =>
  (FRIENDLY.find(([script]) => script.test(text))?.[1] ?? []).reduce(
    (letters, [from, to]) => letters.replaceAll(from, to),
    reading.normalize("NFC")
  )

/** Our letters for writing that has others, else the sounds in phonetic signs. */
function readingOf(entry: Entry, text: string): string {
  const latin = /^[\p{Script=Latin}\p{N}\p{P}\s]+$/u.test(text)
  if (!latin) {
    const romanised = (entry.forms ?? [])
      .filter(({ word, tags }) => word && tags?.includes("romanization"))
      .map(({ word }) => word!)
    // Of the two for Persian, the one with "â" is how it is said in Iran.
    const usual = romanised.find((word) => word.includes("â")) ?? romanised[0]
    return usual ? friendly(usual, text) : ""
  }
  const sounds = (entry.pronunciations ?? []).filter(
    ({ type, text }) => type === "ipa" && text && !/^-|-[/\]]$/.test(text)
  )
  const usual =
    sounds.find(
      ({ text, tags = [] }) => text!.startsWith("/") && !tags.length
    ) ??
    sounds.find(({ text }) => text!.startsWith("/")) ??
    sounds[0]
  // "/ˈɡɾaθjas/ [ˈɡɾa.θjas]" says it twice.
  return usual?.text?.replace(/(?<=\/)\s*\[.*$/, "") ?? ""
}

/** Russian is learned with its stress, Arabic and Hebrew with their vowels: "вода́". */
function writtenOut(entry: Entry, text: string) {
  const canonical = entry.forms?.find(({ tags }) =>
    tags?.includes("canonical")
  )?.word
  return canonical && canonical !== text && unmarked(canonical) === text
    ? canonical
    : undefined
}

export type Reading =
  | {
      kind: "word"
      word: Word
      /** It has a meaning, and isn't only grammar: worth learning by itself. */
      plain: boolean
    }
  /** Only a form of another word, which is the one to learn. */
  | { kind: "form"; of: string }
  | { kind: "none" }

/** Words whose forms are learned one by one: "me" isn't looked up as "yo". */
const SMALL = /^(pronoun|determiner|adverb|phrase|conjunction|preposition)$/

/** What an entry says about a word. */
export function readEntry(data: Dictionary, text: string): Reading {
  const word = data.word || text
  let base: string | null = null
  let blocked = false
  const kinds: string[] = []
  const meanings: string[] = []
  const explained: string[] = []
  let first: Entry | undefined

  for (const entry of data.entries ?? []) {
    if (NO_WORD.test(entry.partOfSpeech ?? "")) continue
    const kind = kindOf(entry.partOfSpeech)
    const senses = (entry.senses ?? [])
      .flatMap((sense) => [sense, ...(sense.subsenses ?? [])])
      .filter(
        ({ definition }) => definition && !LETTER_OR_NOTE.test(definition)
      )
    // A word that is a slur first of all isn't one to hand out, whatever else it means.
    if (senses[0]?.tags?.some((tag) => NEVER.test(tag))) {
      blocked ||= !meanings.length
      continue
    }
    const own = senses.filter((sense) => !isForm(sense))
    const wanted = own.filter(
      ({ tags = [] }) => !tags.some((tag) => UNWANTED.test(tag))
    )
    const found = (wanted.length ? wanted : own.slice(0, 1))
      .filter(({ tags = [] }) => !tags.some((tag) => NEVER.test(tag)))
      .map(({ definition }) => shorten(definition!))
      .filter(Boolean)
    const forms = senses.filter(isForm)
    if (SMALL.test(kind))
      found.unshift(
        ...forms.flatMap((sense) => glossOf(sense) ?? []).slice(0, 2)
      )
    if (!found.length) {
      if (forms.length && !meanings.length)
        base ??= baseOf(forms[0], entry.language?.code)
      continue
    }
    // The same letters, but another word: "вода" is water, and only then the one who is "it" in a game.
    if (first && (kinds.includes(kind) || kinds[0] === "pronoun")) continue
    first ??= entry
    if (kind) kinds.push(kind)
    const clear = found.filter((meaning) => !EXPLAINS.test(meaning))
    explained.push(...found.filter((meaning) => EXPLAINS.test(meaning)))
    // The first kind of word is what it usually is, so it gets most of the room.
    for (const meaning of clear.slice(0, meanings.length ? 1 : 3))
      if (
        !meanings.some((other) => other.toLowerCase() === meaning.toLowerCase())
      )
        meanings.push(meaning)
  }

  // "es" is a form of ser before it is anything else.
  if (base && base !== word) return { kind: "form", of: base }
  const plain = meanings.length > 0
  if (!plain) meanings.push(...explained.slice(0, 2))
  if (blocked && !meanings.length) return { kind: "none" }
  if (first && meanings.length) {
    const gender = kinds[0] === "noun" ? genderOf(first) : undefined
    const other = writtenOut(first, word)
    const measures = measuresIn(first)
    return {
      kind: "word",
      plain,
      word: {
        text: word,
        reading: readingOf(first, word),
        ...(other ? { other } : {}),
        kinds: kinds.slice(0, 2),
        meanings: meanings.slice(0, 4),
        ...(gender ? { gender } : {}),
        ...(measures?.length ? { measures } : {}),
        ...(data.source?.url ? { source: data.source.url } : {}),
      },
    }
  }
  return { kind: "none" }
}
