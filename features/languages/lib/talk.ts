/** A conversation in the language someone learns: what the AI that plays Pika is told, and reading what it answers. */
import z from "zod"
import { extractJson } from "@/features/learning/lib/json"
import type { TalkTurn } from "../types"
import { tight } from "./answers"
import {
  isEnglish,
  isLatin,
  isMandarin,
  type Language,
  type Level,
  scriptOf,
} from "./catalog"
import { REMEMBERED, type Scene } from "./scenes"

/** The most of one turn that the AI gets to see. */
const LONGEST = 600

/** How the AI writes down how something is read. Chinese gets its pinyin from us, and our own letters need nothing. */
const readingIn = (language: Language) =>
  language.id === "ja"
    ? "all in hiragana, with a space between the words"
    : isMandarin(language) || isLatin(language)
      ? null
      : "in Latin letters"

const SCRIPTS = {
  Hans: ", in simplified characters",
  Hant: ", in traditional characters",
}

/** How to talk to someone who knows about this many words. */
const paceFor = (known: number) =>
  known < 400
    ? "They are a beginner and know very few words. Use only the most common words, in very short and simple sentences."
    : known < 1500
      ? "They know the basics. Use everyday words, in simple sentences."
      : known < 3000
        ? "They get by. Talk about everyday things as people do, without rare words."
        : "They are fairly fluent. Talk as you would to anyone."

export function talkPrompt({
  language,
  scene,
  level,
  known,
  words,
}: {
  language: Language
  scene: Scene
  level: Level
  /** About how many words the learner knows. */
  known: number
  /** Some of those they learned here. */
  words: string[]
}) {
  const { name, own, order } = language
  const script = scriptOf(language)
  const mandarin = isMandarin(language)
  const reading = readingIn(language)
  const read = reading ? { reading: `how that is read, ${reading}` } : {}
  const meaning = isEnglish(language)
    ? {}
    : { translation: "what that means in English" }
  const form = {
    say: `what you say next, in ${name}`,
    ...read,
    ...meaning,
    correction: {
      better: `what they said last, as a native speaker would say it`,
      ...read,
      why: "what was wrong, in one short sentence in English",
    },
    ideas: [{ text: "something they could answer", ...read, ...meaning }],
    reached: scene.goals.length ? [1] : [],
  }
  const graded = order === "hsk" || order === "jlpt"

  return [
    `You help someone practise ${name} by playing a scene with them. You are ${scene.part}. Stay in that part.`,
    [
      "How you talk:",
      `- Only in ${name} (${own})${script ? SCRIPTS[script] : ""}, the way people really talk, and only one or two short sentences at a time.`,
      `- ${paceFor(known)}${graded ? ` They are learning the words of ${level.name}.` : ""}`,
      "- End with something they can answer, so that it goes on.",
      "- Go by what they mean, even with mistakes in it or half in English. Don't correct them in what you say: that has its own place below.",
      ...(words.length
        ? [
            `- They have learned these words. Use some of them where they fit: ${words.join(", ")}.`,
          ]
        : []),
    ].join("\n"),
    ...(scene.goals.length
      ? [
          [
            "What they want to manage in this scene:",
            ...scene.goals.map((goal, index) => `${index + 1}. ${goal}`),
            "Give them an opening for each, one after the other, but leave the doing to them. Once they managed all of it, bring the scene to a friendly end.",
          ].join("\n"),
        ]
      : []),
    `Answer with JSON only, in this form:\n${JSON.stringify(form, null, 2)}`,
    [
      '- "correction" is only about the last thing they said. It is null when that was right. It is null as well when only capitals or punctuation were off, as they may have said it aloud. If a part of it was in English, show how to say that.',
      ...(mandarin
        ? [
            "- What they said may have been written down by a computer that listened. Don't correct a character that sounds the same as the right one, like 他 for 她.",
            "- Never write pinyin. It is added afterwards.",
          ]
        : []),
      '- "ideas" are two or three different things they could answer next, as short and simple as they need them.',
      scene.goals.length
        ? '- "reached" has the numbers of what they managed so far, like [1, 3]. It is [] when there is nothing yet.'
        : '- "reached" stays [].',
    ].join("\n"),
  ].join("\n\n")
}

/**
 * The conversation so far, and the question for the next line. All of it is one message: next to answers in plain words,
 * a small model soon stops answering in JSON.
 */
export function talkMessage(turns: TalkTurn[]) {
  const last = turns.slice(-REMEMBERED).map(({ who, text }) => {
    const said = text.length > LONGEST ? `${text.slice(0, LONGEST)} …` : text
    return `${who === "you" ? "Learner" : "You"}: ${said}`
  })
  return last.length
    ? `The scene so far:\n${last.join("\n")}\n\nSay your next line. Answer with the JSON only.`
    : 'The scene begins, and you speak first. There is nothing to correct yet, so "correction" is null. Answer with the JSON only.'
}

const text = z.string().trim().catch("")
const FORM = z.object({
  say: text,
  reading: text,
  translation: text,
  correction: z
    .object({ better: text, reading: text, why: text })
    .nullable()
    .catch(null),
  ideas: z
    .array(z.object({ text, reading: text, translation: text }))
    .catch([]),
  reached: z.array(z.coerce.number().catch(0)).catch([]),
})

/** One text out of JSON that was cut off, or has a mistake further on. */
function partOf(answer: string, name: string) {
  const [, found] =
    new RegExp(`"${name}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`).exec(answer) ?? []
  try {
    return found ? String(JSON.parse(found)) : ""
  } catch {
    return ""
  }
}

/** Only what is said: some models put the pinyin, the English or a gesture in brackets behind it. */
const spoken = (words: string) =>
  words
    .replace(/^(you|pika)\s*[:：]\s*/i, "")
    .replace(/\s*[(（[【][^()（）[\]【】]*[)）\]】]/g, "")
    .replace(/\*+/g, "")
    .trim() || words

const NOT_LATIN = /[^\p{Script=Latin}\P{L}]/u

export type Said = {
  say: { text: string; reading: string; translation: string }
  /** It said whether the last line was right. A cut-off answer may not have come to that. */
  judged: boolean
  correction: { text: string; reading: string; why: string } | null
  ideas: { text: string; reading: string; translation: string }[]
  /** Goals that were reached, by their place. */
  reached: number[]
}

/** Reads what an AI answered. Null when there is nothing in it that Pika could say. */
export function readReply(
  answer: string,
  {
    language,
    goals,
    last,
  }: {
    language: Language
    /** How many there are in the scene. */
    goals: number
    /** What the learner said last. Null when Pika speaks first. */
    last: string | null
  }
): Said | null {
  // A line break inside a text is the commonest mistake in it.
  const flat = answer.replace(/\s+/g, " ").trim()
  const given =
    extractJson(flat) ??
    (flat.includes("{")
      ? Object.fromEntries(
          ["say", "reading", "translation"].map((name) => [
            name,
            partOf(flat, name),
          ])
        )
      : { say: flat })
  const found = FORM.parse(given)
  const fits = (words: string) =>
    words !== "" && (isLatin(language) || NOT_LATIN.test(words))
  const say = spoken(found.say)
  if (!fits(say)) return null

  const read = (reading: string) => (readingIn(language) ? reading : "")
  const better = spoken(found.correction?.better ?? "")
  const ideas = found.ideas.map((idea) => ({
    ...idea,
    text: spoken(idea.text),
    reading: read(idea.reading),
  }))
  return {
    say: {
      text: say,
      reading: read(found.reading),
      translation: found.translation,
    },
    judged: last !== null && "correction" in (given as object),
    correction:
      last !== null && fits(better) && tight(better) !== tight(last)
        ? {
            text: better,
            reading: read(found.correction!.reading),
            why: found.correction!.why,
          }
        : null,
    ideas: ideas
      .filter(
        (idea, index) =>
          fits(idea.text) &&
          ideas.findIndex((one) => one.text === idea.text) === index
      )
      .slice(0, 3),
    reached: [...new Set(found.reached)]
      .filter((number) => Number.isInteger(number))
      .map((number) => number - 1)
      .filter((index) => index >= 0 && index < goals)
      .sort((a, b) => a - b),
  }
}
