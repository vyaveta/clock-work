import z from "zod"
import { LIMITS } from "../options"
import type { Entry, Kind } from "../types"

const text = (most: number) => z.string().max(most).catch("")

/** What was locked, read back. Something that is missing is empty, so an older entry always opens. */
const shape = z.object({
  kind: z.enum(["password", "pin", "wifi", "secret", "note"]).catch("secret"),
  name: z.string().min(1),
  username: text(LIMITS.username),
  secret: text(LIMITS.secret),
  site: text(LIMITS.site),
  note: text(LIMITS.note),
  before: z
    .array(z.object({ secret: z.string(), until: z.string() }))
    .catch([]),
  changed: z.string().catch(""),
})

export function readEntry(json: string): Entry | null {
  try {
    return shape.safeParse(JSON.parse(json)).data ?? null
  } catch {
    return null
  }
}

export const KIND_LABEL: Record<Kind, string> = {
  password: "Password",
  pin: "PIN",
  wifi: "Wi-Fi",
  secret: "Secret",
  note: "Private note",
}
/** What its secret is called in a sentence. */
export const SECRET_WORD: Record<Kind, string> = {
  password: "password",
  pin: "PIN",
  wifi: "Wi-Fi password",
  secret: "secret",
  note: "note",
}

/** What can be typed in by a person. */
export type Draft = Pick<
  Entry,
  "kind" | "name" | "username" | "secret" | "site" | "note"
>
export const EMPTY: Draft = {
  kind: "password",
  name: "",
  username: "",
  secret: "",
  site: "",
  note: "",
}

/** Former passwords that are kept with an entry, for when a change turns out to be wrong. */
const KEPT = 5

/** The secret is never tidied, and everything else loses the spaces around it. */
export function entryFrom(draft: Draft, was: Entry | null, now: string): Entry {
  const before =
    was && was.secret && was.secret !== draft.secret
      ? [{ secret: was.secret, until: now }, ...was.before].slice(0, KEPT)
      : (was?.before ?? [])
  return {
    kind: draft.kind,
    name: draft.name.trim(),
    username: draft.username.trim(),
    secret: draft.kind === "note" ? "" : draft.secret,
    site: draft.site.trim(),
    note: draft.note.trim(),
    before,
    changed: now,
  }
}

export function problemOf(draft: Draft): string | null {
  if (!draft.name.trim()) return "Give it a name, so you can find it again."
  if (draft.kind === "note")
    return draft.note.trim() ? null : "Write what you want to keep."
  return draft.secret ? null : `Enter the ${SECRET_WORD[draft.kind]}.`
}

/** What is wrong with a master password. Null: nothing. */
export function masterProblem(password: string, least: number): string | null {
  const letters = [...password]
  if (letters.length < least) return `Use at least ${least} characters.`
  if (new Set(letters).size < 5) return "Use more different characters."
  if (
    /^(.{1,5})\1+$/.test(password) ||
    /password|qwerty|12345678|letmein|secretkeeper/i.test(password)
  )
    return "This is one of the first a thief would try. Choose something of your own."
  return null
}

/** 0 to 4, for a bar. A few words in a row are the easiest way to a strong one. */
export function strengthOf(password: string): number {
  const length = [...password].length
  const kinds = [/\p{Ll}/u, /\p{Lu}/u, /\d/, /[^\p{L}\d]/u].filter((kind) =>
    kind.test(password)
  ).length
  const points = length * (1 + kinds * 0.25)
  return length === 0
    ? 0
    : points < 14
      ? 1
      : points < 20
        ? 2
        : points < 28
          ? 3
          : 4
}
