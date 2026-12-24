/** The small reading above a word, for writing that doesn't show how it sounds. */
import type { Piece, Word } from "../types"
import { KANA } from "./kana"
import { hasHan, piecesOf } from "./pinyin"

/** 食べる, read たべる: た belongs above 食, and the rest reads itself. */
export function kanaPieces(text: string, reading: string): Piece[] {
  if (!hasHan(text) || !KANA.test(reading)) return [[text]]
  const letters = [...text]
  const sounds = [...reading]
  const same = (at: number) =>
    !hasHan(letters.at(at)!) && letters.at(at) === sounds.at(at)
  let start = 0
  while (start < letters.length && same(start)) start++
  let end = 0
  while (end < letters.length - start && same(-1 - end)) end++
  const between = (list: string[]) =>
    list.slice(start, list.length - end).join("")
  return [
    [letters.slice(0, start).join("")],
    [between(letters), between(sounds)],
    [letters.slice(letters.length - end).join("")],
  ].filter(([part]) => part) as Piece[]
}

/** A word with its reading above it. Null where the reading is better written beside it, or isn't needed. */
export function rubyOf(
  { text, reading }: Pick<Word, "text" | "reading">,
  language: string
): Piece[] | null {
  if (!reading || !hasHan(text)) return null
  if (language.startsWith("zh")) return piecesOf(text, reading)
  return KANA.test(reading) ? kanaPieces(text, reading) : null
}
