/** Calls to the language routes. */
import type {
  Answer,
  Card,
  Course,
  Extras,
  Piece,
  PracticeSet,
  StudySet,
  TalkReply,
  TalkTurn,
  Word,
} from "../types"
import type { Standing } from "../lib/cards"

export class RequestError extends Error {
  constructor(
    message: string,
    /** The same request may work in a moment. */
    readonly again: boolean
  ) {
    super(message)
    this.name = "RequestError"
  }
}

const OFFLINE = "The app could not be reached. Check your connection."

async function send<T>(
  path: string,
  body: Record<string, unknown>,
  options?: RequestInit
): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/campaign/learning/languages${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      ...options,
    })
  } catch {
    throw new RequestError(OFFLINE, true)
  }
  const result = (await response.json().catch(() => null)) as
    | (T & { error?: string })
    | null
  if (response.ok && result) return result
  throw new RequestError(
    result?.error ?? "Something went wrong. Try again.",
    response.status >= 500 || response.status === 409 || response.status === 429
  )
}

const post = <T>(
  action: string,
  body: Record<string, unknown>,
  /** It still arrives when the page is being closed. */
  keepalive = false
) => send<T>("", { action, ...body }, { keepalive })

export type Settings = Partial<
  Pick<Course, "level" | "perDay" | "autoplay" | "slow" | "readings">
>
export type FoundWord = { word: Word; standing: Standing | null }

export const addLanguage = (course: {
  language: string
  level: string
  perDay: number
  today: string
}) => post("add", course)

export const saveSettings = (language: string, settings: Settings) =>
  post("settings", { language, settings })

export const removeLanguage = (language: string) => post("remove", { language })

export const getStudySet = (input: {
  language: string
  today: string
  more: number
}) => post<StudySet>("study", input)

/** Has tomorrow's words looked up. Whether that works out makes no difference today. */
export const prepareWords = (language: string) =>
  post("prepare", { language }, true).catch(() => null)

/** Examples and recordings. Recordings are there sooner, so they can be asked for on their own. */
export const getExtras = async (
  language: string,
  words: string[],
  only?: "sentences" | "recordings"
) =>
  (
    await post<{ extras: Record<string, Extras> }>("extras", {
      language,
      words,
      only,
    })
  ).extras

export const gradeWord = async (input: {
  language: string
  text: string
  answer: Answer
  today: string
  minutes: number
}) => (await post<{ card: Card }>("grade", input, true)).card

export const addTime = (input: {
  language: string
  today: string
  minutes: number
}) => post("time", input, true)

export const getPractice = (language: string) =>
  post<PracticeSet>("practice", { language })

export const savePractice = (input: {
  language: string
  today: string
  minutes: number
  missed: string[]
}) => post("practised", input, true)

export const findWords = (
  language: string,
  query: string,
  /** It is in the language, and not in English. */
  written: boolean
) =>
  post<{ words: FoundWord[]; trouble: boolean }>("find", {
    language,
    query,
    written,
  })

export const addWord = async (input: {
  language: string
  text: string
  meaning: string
}) => (await post<{ word: Word }>("addWord", input)).word

export const removeWord = (language: string, text: string) =>
  post("removeWord", { language, text })

/** Pika's next line in a conversation. */
export const askPika = (
  input: { language: string; scene: string; turns: TalkTurn[] },
  signal: AbortSignal
) => send<TalkReply>("/talk", input, { signal })

/** Chinese with its pinyin. */
export const readText = async (language: string, text: string) =>
  (await post<{ pieces: Piece[] }>("read", { language, text })).pieces
