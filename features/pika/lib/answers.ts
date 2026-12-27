/** Reading an answer to something Pika asked: yes or no, or one of a few options. */
import type { Option } from "./meaning"
import { pick, rank } from "./names"
import { matches, readWords, textOf, toNumber, trimWords } from "./text"

const YES =
  "(yes|yeah|yep|yup|yes please|sure|ok|okay|do it|go ahead|go for it|run it|confirm|confirmed|correct|right|thats right|please do|please|absolutely|of course|sounds good|definitely|approve|save it|create it|make it|add it|start it|yes do it|yes go ahead|yes run it|yes save it|yes create it)"
const NO =
  "(no|nope|nah|no thanks|cancel|dont|do not|dont do it|stop|never mind|nevermind|not now|forget it|leave it|no dont|wait|hold on|not yet|abort)"

const answerWords = (sentence: string) =>
  trimWords(readWords(sentence), ["pika", "um", "uh", "well", "oh"], ["pika"])

/** Whether an answer agrees, turns it down, or is about something else (null). */
export function readYesNo(sentence: string): boolean | null {
  const words = answerWords(sentence)
  if (matches(words, NO, `${NO} (thanks|thank you|pika|please)`)) return false
  if (matches(words, YES, `${YES} (please|thanks|thank you|pika)`)) return true
  return null
}

/** The same in a few of the languages people talk to Pika in. The Yes button is there for all the others. */
const AGREES = new Set(
  "yes yeah yep yup sure ok okay confirm confirmed absolutely definitely correct proceed please sí si claro vale oui ouais ja klar genau sim claro sì certo haan han ha haa ji हाँ हां जी ठीक അതെ ശരി ஆம் சரி అవును సరే ಹೌದು হ্যাঁ ہاں نعم اجل да ага はい うん 네 예 是 好 对 可以 ya evet tak".split(
    " "
  )
)
const REFUSES = new Set(
  "no nope nah not don don't dont never stop cancel wait non nein nicht não nao nahi nahin नहीं मत വേണ്ട வேண்டாம் వద్దు ಬೇಡ না نہیں لا нет いいえ 아니요 不 tidak hayır nie".split(
    " "
  )
)

/**
 * Whether a stretch of talk holds a clear yes (true), a no (false) or neither (null). For a live conversation, where
 * nobody answers with one word: "yeah, that looks good, go ahead".
 */
export function saysYes(said: string): boolean | null {
  const words = said.toLowerCase().match(/[\p{L}\p{M}']+/gu) ?? []
  if (words.some((word) => REFUSES.has(word))) return false
  return words.some((word) => AGREES.has(word)) ||
    /\b(go ahead|do it|go for it|sounds good)\b/i.test(said)
    ? true
    : null
}

const ORDER = ["first", "second", "third", "fourth", "fifth"]

/** The words of a label, also those within a name: "lease.docx" is "lease", "docx", and a "word" file. */
const within = (label: string) =>
  readWords(
    label.replace(/\.docx\b/gi, " docx word").replace(/[^\p{L}\p{N}]+/gu, " ")
  ).map((word) => word.text)

/** The option that has all of the words, when no other has anything like them: "the pdf". */
function onlyWith(words: string[], options: Option[]): Option | null {
  const alike = options.filter((option) => {
    const label = within(option.label)
    return words.every((word) =>
      label.some((other) => other.startsWith(word) || word.startsWith(other))
    )
  })
  return words.length > 0 && alike.length === 1 ? alike[0] : null
}

/** Which of the options an answer means: by its number, by its place, or by its name. */
export function readChoice(sentence: string, options: Option[]): Option | null {
  const words = trimWords(
    answerWords(sentence),
    [
      "the",
      "option",
      "number",
      "choose",
      "pick",
      "take",
      "go with",
      "ill take",
      "i want",
      "id like",
      "lets go with",
    ],
    ["one", "option", "file", "please"]
  )
  if (options.length === 1) return readYesNo(sentence) ? options[0] : null
  const said = textOf(words)
  const place = ORDER.indexOf(said)
  if (place >= 0) return options[place] ?? null
  if (said === "last") return options.at(-1) ?? null
  const number = toNumber(words)
  if (number !== null && words[0]?.text !== "a" && words[0]?.text !== "an")
    return options[number - 1] ?? null
  const found = pick(
    words,
    options.map((option, index) => ({
      id: String(index),
      label: option.label,
      names: [textOf(readWords(option.label))],
    }))
  )
  if (found && "item" in found) return options[Number(found.item.id)]
  const [best, next] = rank(
    words,
    options.map((option, index) => ({
      id: String(index),
      label: option.label,
      names: [textOf(readWords(option.label))],
    }))
  )
  return best && best.score > 0.5 && (!next || best.score - next.score > 0.1)
    ? options[Number(best.item.id)]
    : onlyWith(
        words.map((word) => word.text),
        options
      )
}
