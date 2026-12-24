import "server-only"
import { customPinyin, OutputFormat, pinyin, segment } from "pinyin-pro"
import { isLight, settled, splitWords } from "../lib/heteronyms"
import { hasHan, withTone } from "../lib/pinyin"
import type { Judge } from "../lib/sentences"
import { tokensOf } from "../lib/tokens"
import type { Piece } from "../types"
import { characters, lexicon, signLevels, withoutVariants } from "./graded"

/** Words that are in neither the lists nor the tool. */
customPinyin({
  朝鲜: "Cháo xiǎn",
  尽可能: "jǐn kě néng",
  咖喱: "gā lí",
  炸鸡: "zhá jī",
  炸鱼: "zhá yú",
})

/** The words of a text one after another, and how many of its characters come before each. */
const placed = (lengths: number[]) => {
  let start = 0
  return lengths.flatMap((length) => {
    const word = { start, length }
    start += length
    return Array.from({ length }, () => word)
  })
}

/** Finds the words in a text. It gets simplified characters for that, as those are what the lists are in. */
async function splitter() {
  const [{ toSimplified }, words] = await Promise.all([characters(), lexicon()])
  return (text: string) => {
    // A god is read like any other "it".
    const plain = withoutVariants(text).replaceAll("祂", "它")
    const letters = [...plain].map((letter) =>
      letter === "著" ? letter : toSimplified(letter)
    )
    const inWord = placed(splitWords(letters, (word) => words.get(word)?.level))
    return { letters, words, inWord }
  }
}

/** Mandarin with the pinyin of each character. It goes by the words around it: 得 is de, dé or děi. */
export async function readChinese(text: string): Promise<Piece[]> {
  const letters = [...text]
  const { letters: simple, words, inWord } = (await splitter())(text)
  const guessed = pinyin(simple.join(""), { type: "all", toneSandhi: false })
  if (guessed.length !== letters.length) return [[text]]
  const theirs = placed(
    segment(simple.join(""), { format: OutputFormat.AllSegment }).map(
      ({ origin }) => [...origin].length
    )
  )

  const soundOf = (at: number) => {
    const { start, length } = inWord[at]
    if (length > 1)
      return words.get(simple.slice(start, start + length).join(""))!.sounds[
        at - start
      ]
    // A word the tool found counts, unless it is made of parts of others.
    const word = theirs[at]
    const whole = inWord
      .slice(word.start, word.start + word.length)
      .every((one) => one.length === 1)
    const sound =
      settled(simple, at, word.length === 1 || !whole) ??
      (whole
        ? guessed[at].pinyin
        : pinyin(simple[at], { type: "all" })[0].pinyin)
    return isLight(simple, at) ? withTone(sound, 5) : sound
  }

  const pieces: Piece[] = []
  letters.forEach((letter, at) => {
    const last = pieces.at(-1)
    const sound = hasHan(letter) ? soundOf(at) : ""
    if (sound) pieces.push([letter, sound])
    else if (last && !last[1]) last[0] += letter
    else pieces.push([letter])
  })
  return pieces
}

type Split = ReturnType<Awaited<ReturnType<typeof splitter>>>

/**
 * A text cut into its words, and what is between them. Characters that are in no word of the lists stay alone, unless
 * they are one word to the computer and `joins` lets them.
 */
function wordsIn(
  text: string,
  { letters, words, inWord }: Split,
  joins: (letters: string[]) => boolean
) {
  const starts = new Set(inWord.map(({ start }) => start))
  let at = 0
  for (const { text: token } of tokensOf(text, "zh")) {
    const rest = [...token].map((_, index) => at + index)
    at += rest.length
    const its = rest.map((index) => letters[index])
    if (
      rest.every((index) => inWord[index].length === 1) &&
      // One of the lists that is in pieces isn't that word here.
      !(its.length > 1 && words.has(its.join(""))) &&
      joins(its)
    )
      rest.slice(1).forEach((index) => starts.delete(index))
  }
  return [...text].reduce<string[]>((found, letter, index) => {
    if (starts.has(index)) found.push(letter)
    else found[found.length - 1] += letter
    return found
  }, [])
}

/** Names are in no list, and have characters in them that aren't in any. */
const isName = (letters: string[], { words }: Split) =>
  letters.some((letter) => !words.has(letter))

/** Characters that go with almost anything. To the computer 我的 and 一个 are words, too. */
const LOOSE =
  /[我你您他她它们咱自这那哪此每各某另的地得了着过吧吗呢啊呀嘛不没别是在有很太更最真挺也都就还又再才只却便要会能可应该想去来到出进上下起把被让给跟和与从对向比于为而但因所以并一二两三四五六七八九十百千万半第几多少个种件张条位名次遍份座台块]/

/** Cuts a text into words to look up. They may be in no list, like 回家. */
export async function wordFinder() {
  const split = await splitter()
  return (text: string) => {
    const found = split(text)
    return wordsIn(
      text,
      found,
      (letters) =>
        isName(letters, found) || !letters.some((letter) => LOOSE.test(letter))
    )
  }
}

/** Finds the words of a sentence, and says how far ahead those are for someone at a level: 0 when they are all known. */
export async function judgeFor(level: number): Promise<Judge> {
  const [split, signs] = await Promise.all([splitter(), signLevels()])
  return {
    words(text) {
      const found = split(text)
      return wordsIn(text, found, (letters) => isName(letters, found))
    },
    hardness(text) {
      const { letters, words, inWord } = split(text)
      return inWord.reduce((sum, { start, length }, at) => {
        if (at !== start || !hasHan(letters[at])) return sum
        const word = words.get(letters.slice(start, start + length).join(""))
        const known = word?.level ?? signs.get(letters[at]) ?? 8
        return sum + Math.max(0, known - level)
      }, 0)
    },
  }
}
