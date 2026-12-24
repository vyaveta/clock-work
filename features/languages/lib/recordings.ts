/** Finding somebody saying a word among the sounds of Wikimedia Commons, by what the files are called. */
import { commonsFile, type Page } from "@/features/music/lib/commons"
import type { Recording } from "../types"

/** Licences that let anyone play it in an app. */
const FREE = /^(CC0|Public domain|CC BY(-SA)? [\d.]+)/i

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const plain = (text: string) =>
  text.normalize("NFC").replace(/_/g, " ").replace(/’/g, "'").toLowerCase()

/**
 * Whether a file is this word in this language. They are called "De-Haus.ogg", "Es-mx-casa.ogg", or for the recordings
 * of Lingua Libre "LL-Q188 (deu)-Sebastian Wallroth-Haus.wav". A page also lists those of other languages.
 */
export function saysWord(
  file: string,
  word: string,
  { dictionary, sentences }: { dictionary: string; sentences: string }
): boolean {
  const name = plain(file.replace(/^File:/i, ""))
  const said = escaped(plain(word))
  const type = "\\.(ogg|oga|wav|flac|mp3|opus)$"
  // "De-Haus2.ogg" is another take, and so is "De-Haus-2.ogg".
  return [
    `^ll-q\\d+ \\(${sentences}\\)-.+-${said}${type}`,
    `^${dictionary}(-[a-z]{2,8})?-(der |die |das |el |la |le |un |une |l'|to )?${said}([- ]?\\d)?${type}`,
  ].some((pattern) => new RegExp(pattern, "i").test(name))
}

/** Who to thank: the name in "Speaker: Rodelar Recorder: Rodelar", which is how some of them are signed. */
const nameOf = (credit: string) =>
  credit
    .replace(/^No machine-readable author provided\.\s*(\S+) assumed.*$/, "$1")
    .replace(/^Speaker:\s*(.+?)(\s+Recorder:.*)?$/, "$1") || "Unknown author"

/** The files Commons told about that may be played, by name. */
export function readRecordings(response: unknown): Map<string, Recording> {
  const { query } = response as { query?: { pages?: Page[] } }
  return new Map(
    (query?.pages ?? []).flatMap((page) => {
      const file = commonsFile(page)
      return file && FREE.test(file.license)
        ? [
            [
              plain(file.name),
              {
                urls: [file.url],
                by: nameOf(file.artist),
                license: file.license,
                licenseUrl: file.licenseUrl,
                page: file.page,
              },
            ] as const,
          ]
        : []
    })
  )
}

/** Everybody at Wikimedia Commons whose recordings of Mandarin come with the app. Its pages name them. */
export const SPEAKERS = [
  "Yue Tan",
  "Wei Gao",
  "Vion Nicolas",
  "易",
  "Sjors Provoost",
  "Xudong Yang",
  "一隻北極熊",
]

export const recordingNamed = (found: Map<string, Recording>, file: string) =>
  found.get(plain(file.replace(/^File:/i, ""))) ?? null
