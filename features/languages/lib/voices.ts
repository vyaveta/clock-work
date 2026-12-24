/** Which of the voices on someone's device can say a language, and what to give them to say a word right. */
import type { Word } from "../types"

export type Voice = {
  name: string
  /** Like "zh-CN", or "zh_CN" on some phones. */
  lang: string
  voiceURI: string
  default: boolean
}

/** Codes for the same language. */
const SAME = [
  ["zh", "cmn"],
  ["nb", "no", "nn"],
  ["fil", "tl"],
  ["he", "iw"],
  ["id", "in"],
  ["el", "grc"],
]

const partsOf = (tag: string) => {
  const [base, ...rest] = tag.replaceAll("_", "-").toLowerCase().split("-")
  return { base, rest }
}
const familyOf = (base: string) =>
  SAME.find((codes) => codes.includes(base)) ?? [base]

/** Hong Kong and Macao write "zh" for Cantonese, which reads Mandarin with quite other sounds. */
const isCantonese = ({ base, rest }: ReturnType<typeof partsOf>) =>
  base === "yue" ||
  (base === "zh" && rest.some((r) => r === "hk" || r === "mo"))

export function fits(voice: Pick<Voice, "lang">, speech: string): boolean {
  const [has, wants] = [partsOf(voice.lang), partsOf(speech)]
  return isCantonese(wants) || isCantonese(has)
    ? isCantonese(wants) && isCantonese(has)
    : familyOf(wants.base).includes(has.base)
}

/** Made for fun, or as robots. They come with Apple's devices. */
const ODD =
  /^(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i

/** The voices that speak a language, the one to learn from first. */
export function voicesOf<V extends Voice>(voices: V[], speech: string): V[] {
  const wanted = partsOf(speech)
  const score = ({ name, lang, default: usual }: Voice) => {
    const { base, rest } = partsOf(lang)
    const region = rest.find((part) => part.length === 2)
    return (
      (/natural|neural|premium|enhanced|siri/i.test(name) ? 8 : 0) +
      (/google/i.test(name) ? 4 : 0) +
      (region && wanted.rest.includes(region) ? 6 : 0) +
      (base === wanted.base ? 1 : 0) +
      (usual ? 1 : 0) -
      // "zh-CN-liaoning" speaks a dialect.
      (rest.some((part) => part.length > 4) ? 10 : 0) -
      (ODD.test(name) ? 20 : 0)
    )
  }
  return voices
    .filter((voice) => fits(voice, speech))
    .sort((a, b) => score(b) - score(a))
}

/** "Microsoft Xiaoxiao Online (Natural) - Chinese (Mainland)" is long. */
export const shortName = (name: string) =>
  name
    .replace(/^(Microsoft|Google)\s+/i, "")
    .replace(/\s+-\s+.*$/, "")
    .replace(/\s+Online\b/i, "")
    .trim() || name

/** What to give a voice, so that it reads a word the way it is meant. */
export function sayable(
  { text, reading, other }: Pick<Word, "text" | "reading" | "other">,
  { id, rtl }: { id: string; rtl: boolean }
): string {
  // Arabic and Hebrew leave out vowels, and a voice would have to guess them.
  if (rtl && other) return other
  // 日 by itself could be hi, nichi or jitsu.
  if (id === "ja" && reading && [...text].length === 1) return reading
  return text
}

/** Languages Google's most natural voices speak. Asking for another one fails. */
const GOOGLE = new Set(
  "ar-XA bg-BG bn-IN cmn-CN cs-CZ da-DK de-DE el-GR en-AU en-GB en-IN en-US es-ES es-US et-EE fi-FI fr-CA fr-FR gu-IN he-IL hi-IN hr-HR hu-HU id-ID it-IT ja-JP kn-IN ko-KR lt-LT lv-LV ml-IN mr-IN nb-NO nl-BE nl-NL pa-IN pl-PL pt-BR ro-RO ru-RU sk-SK sl-SI sr-RS sv-SE sw-KE ta-IN te-IN th-TH tr-TR uk-UA ur-IN vi-VN yue-HK".split(
    " "
  )
)
const GOOGLE_NAMES: Record<string, string> = {
  "zh-CN": "cmn-CN",
  "zh-TW": "cmn-CN",
  "zh-HK": "yue-HK",
  "ar-SA": "ar-XA",
  "bn-BD": "bn-IN",
  "ur-PK": "ur-IN",
}

/** Google's voice for a language. Each of its voices belongs to one. Null when there is none. */
export function googleVoice(speech: string): string | null {
  const code = GOOGLE_NAMES[speech] ?? speech
  return GOOGLE.has(code) ? `${code}-Chirp3-HD-Aoede` : null
}
