import "server-only"
import { createHash } from "node:crypto"
import { COMMONS_FILE } from "@/features/music/lib/commons"
import { commonsPage } from "@/features/music/lib/track"
import { isMandarin, scriptOf, type Language } from "../lib/catalog"
import { soundKey, type Tile } from "../lib/exercises"
import {
  asSpoken,
  piecesOf,
  soundsOf,
  toneless,
  toneOf,
  typedPinyin,
} from "../lib/pinyin"
import { readRecordings, recordingNamed, saysWord } from "../lib/recordings"
import type { Recording, Word } from "../types"
import { characters, lexicon } from "./graded"
import { askJson } from "./web"

/**
 * People saying words. For Mandarin they are from Audio-CMN and from Wikimedia Commons, and which file is which word was
 * worked out ahead. For other languages the word's page in Wiktionary lists its files on Commons, which tells who made
 * them.
 */

type AudioCmn = {
  commit: string
  /** The words it has, in simplified characters, with a space between them. */
  words: string
  /** The syllables it has: "xue2". */
  syllables: string
}
type Commons = {
  credits: [by: string, license: string, licenseUrl: string][]
  /** By pinyin: who made it, and what the file is called where that isn't "Zh-xuéxí.ogg". */
  files: Record<string, number | [credit: number, file: string]>
}

const audioCmn = once(async () => {
  const data = await import("../data/audio-cmn.json")
  const { commit, words, syllables } = data.default as AudioCmn
  return {
    root: `https://cdn.jsdelivr.net/gh/hugolpz/audio-cmn@${commit}/64k`,
    words: new Set(words.split(" ")),
    syllables: new Set(syllables.split(" ")),
  }
})
const commons = once(
  async () =>
    (await import("../data/recordings.json")).default as unknown as Commons
)

/** Reads something the first time it is asked for. */
function once<T>(read: () => Promise<T>) {
  let known: Promise<T> | undefined
  return () => (known ??= read())
}

const byAudioCmn = (by: string, urls: string[]): Recording => ({
  urls,
  by,
  license: "CC BY-SA 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  page: "https://github.com/hugolpz/audio-cmn",
})

/** What the file of a syllable is called: "xue2" for xué, and "lv4" for lǜ. One of them breaks the rule. */
function fileOf(syllable: string) {
  const name =
    toneless(syllable).toLowerCase().replaceAll("ü", "v") + toneOf(syllable)
  return name === "ju4" ? "jv4" : name
}

/** Commons keeps an MP3 of every sound, in folders named after the sum of the file's name. */
function mp3Of(file: string) {
  const name = file.replaceAll(" ", "_")
  const sum = createHash("md5").update(name).digest("hex")
  const path = encodeURIComponent(name)
  return `https://upload.wikimedia.org/wikipedia/commons/transcoded/${sum[0]}/${sum.slice(0, 2)}/${path}/${path}.mp3`
}

async function onCommons(reading: string): Promise<Recording | null> {
  const { credits, files } = await commons()
  const sound = typedPinyin(reading)
  const found = Object.hasOwn(files, sound) ? files[sound] : undefined
  if (found === undefined) return null
  const [credit, file] = Array.isArray(found)
    ? found
    : [found, `Zh-${sound}.ogg`]
  const [by, license, licenseUrl] = credits[credit]
  return {
    urls: [mp3Of(file)],
    by,
    license,
    licenseUrl,
    page: commonsPage(file),
  }
}

async function mandarinRecording(
  word: Pick<Word, "text" | "other" | "reading">
): Promise<Recording | null> {
  const { root, words, syllables } = await audioCmn()
  const said = soundsOf(asSpoken(piecesOf(word.text, word.reading))).map(fileOf)
  const spelled =
    said.length > 0 && said.every((name) => syllables.has(name))
      ? byAudioCmn(
          "Chen Wang",
          said.map((name) => `${root}/syllabs/cmn-${name}.mp3`)
        )
      : null
  // Many characters have several readings, so one by itself goes by its pinyin.
  if (said.length === 1) return spelled ?? onCommons(word.reading)
  const whole = [word.text, word.other].find((text) => text && words.has(text))
  if (whole)
    return byAudioCmn("Yue Tan", [
      `${root}/hsk/cmn-${encodeURIComponent(whole)}.mp3`,
    ])
  return (await onCommons(word.reading)) ?? spelled
}

/** Somebody saying each of these words out of some sentences, by `soundKey`. Only Mandarin's are known ahead. */
export async function tileSounds(
  language: Language,
  tiles: Tile[]
): Promise<Record<string, string[]>> {
  if (!isMandarin(language)) return {}
  const [{ convert }, words] = await Promise.all([characters(), lexicon()])
  const found = await Promise.all(
    Array.from(
      new Map(tiles.map((tile) => [soundKey(tile), tile])),
      async ([key, tile]) => {
        const text =
          scriptOf(language) === "Hant" ? convert(tile.text, "Hans") : tile.text
        const said = (sounds: string[]) =>
          mandarinRecording({ text, reading: sounds.join(" ") })
        const listed = words.get(text)?.sounds ?? []
        const recording =
          (await said(soundsOf(tile.pieces))) ??
          // 个 is light in 这个. By itself it has its tone.
          (listed.length === 1 ? await said(listed) : null)
        return recording ? [[key, recording.urls] as const] : []
      }
    )
  )
  return Object.fromEntries(found.flat())
}

type Images = {
  continue?: Record<string, string>
  query?: {
    normalized?: { from: string; to: string }[]
    pages?: { title?: string; images?: { title?: string }[] }[]
  }
}

const query = (host: string, params: Record<string, string>) =>
  `https://${host}/w/api.php?${new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    ...params,
  })}`

/** The sound files on the pages of some words. */
async function filesOn(titles: string[]) {
  const files = new Map<string, string[]>()
  let next: Record<string, string> = {}
  for (let round = 0; round < 3; round++) {
    const answer: Images | null = await askJson<Images>(
      query("en.wiktionary.org", {
        prop: "images",
        imlimit: "500",
        titles: titles.join("|"),
        ...next,
      })
    )
    for (const { title = "", images = [] } of answer?.query?.pages ?? [])
      files.set(title, [
        ...(files.get(title) ?? []),
        ...images.flatMap(({ title: file }) => file ?? []),
      ])
    if (!answer?.continue) break
    next = answer.continue
  }
  return files
}

/** Somebody saying each of these words, by the word. Null where nobody was found. Up to 50 words. */
export async function findRecordings(
  language: Language,
  words: Word[]
): Promise<Map<string, Recording | null>> {
  if (isMandarin(language))
    return new Map(
      await Promise.all(
        words.map(
          async (word) => [word.text, await mandarinRecording(word)] as const
        )
      )
    )

  const pages = await filesOn(words.map(({ text }) => text))
  const codes = {
    dictionary: language.id.split("-")[0],
    sentences: language.sentences,
  }
  // Three each is plenty: one of them can be played.
  const files = new Map(
    words.map(({ text }) => [
      text,
      (pages.get(text) ?? [])
        .filter((file) => saysWord(file, text, codes))
        .slice(0, 3),
    ])
  )
  const titles = [...new Set([...files.values()].flat())].slice(0, 50)
  const found = titles.length
    ? readRecordings(
        await askJson(
          query("commons.wikimedia.org", {
            titles: titles.join("|"),
            ...COMMONS_FILE,
          })
        )
      )
    : new Map<string, Recording>()
  return new Map(
    words.map(({ text }) => [
      text,
      files
        .get(text)!
        .map((file) => recordingNamed(found, file))
        .find(Boolean) ?? null,
    ])
  )
}
