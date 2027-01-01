/**
 * Understanding what someone types to Secret Keeper, with patterns and without an AI, so that a password never has to
 * leave the page to be understood. What was understood is always shown before it is saved. Pure.
 */
import type { Draft } from "./entry"
import { EMPTY } from "./entry"
import { knownName, likeness, squeeze } from "./words"

export type Want = "secret" | "username"
export type Understood =
  | {
      do: "save"
      draft: Draft
      /** The name as it was written, when a typo in it was put right. */
      written: string | null
      /** Other ways to read the secret: without the full stop, or only its first word. */
      others: string[]
    }
  | { do: "make"; name: string }
  | { do: "ask"; words: string; want: Want }
  | { do: "remove"; words: string }
  | { do: "list" }
  | { do: "lock" }
  | { do: "help" }
  | { do: "unsure" }

const KEY =
  "(?:password|passcode|passphrase|pass|pwd|pw|pin(?:\\s+(?:code|number))?)"
const USER =
  "(?:user\\s?name|user\\s?id|login\\s+id|login\\s+name|login|e-?mail(?:\\s+(?:id|address))?|mail\\s+id|user)"
/** "is", ":", "=" or an arrow. */
const IS =
  "(?:\\s+(?:is\\s+now|is|was|will\\s+be)(?:\\s*[:=])?\\s+|\\s*(?:[:=]|[-=]>)\\s*)"
const FOR = "(?:for|of|to|on|at|in|from)"
const SAVE =
  "(?:save|store|remember|keep|add|note(?:\\s+down)?|write\\s+down|put\\s+down)"
const MY = "(?:my|the|our|a|an)"

const pattern = (source: string) => new RegExp(source, "isu")

/** What can stand before and after a name without being a part of it. */
const BEFORE = new Set(
  "hey hi hello yo ok okay so and also but please pls plz kindly can could would you i im i'm i've ive we want need to like just now save store remember keep add note down write put that this these the my our a an new old is are for of on at in from by way here here's heres let me tell got have has had made created changed change update updated set reset its it's it know secret keeper bro man um uh about as with".split(
    " "
  )
)
const AFTER = new Set(
  "account accounts app application website site page portal login my the our new old current and is it its please pls so now for of on at as s".split(
    " "
  )
)
const plainWord = (word: string) =>
  word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")

function bareName(written: string): string {
  const words = written
    .replace(/['’]s\b/giu, "")
    .split(/\s+/)
    .filter((word) => plainWord(word))
  while (words.length && BEFORE.has(plainWord(words[0]))) words.shift()
  while (words.length && AFTER.has(plainWord(words.at(-1)!))) words.pop()
  return words.join(" ").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}+)]+$/gu, "")
}

const CAPITALS = new Set("atm sbi otp pan upi vpn id tv".split(" "))

/** "sbi atm" is "SBI ATM" and "home wifi" is "Home wifi". Anything with capitals of its own stays. */
function dressed(name: string) {
  if (/\p{Lu}/u.test(name)) return name
  if (/^wi-?\s?fi$/.test(name)) return "Wi-Fi"
  const words = name
    .split(" ")
    .map((word) =>
      CAPITALS.has(word) || /^[bcdfghj-np-tvwxz]{2,4}$/.test(word)
        ? word.toUpperCase()
        : word
    )
    .join(" ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function named(
  written: string
): Pick<Extract<Understood, { do: "save" }>, "written"> & { name: string } {
  const bare = bareName(written).slice(0, 80)
  const known = bare && knownName(bare)
  if (known)
    return {
      name: known,
      written: squeeze(known) === squeeze(bare) ? null : dressed(bare),
    }
  return { name: bare && dressed(bare), written: null }
}

/** Words that go on after a password, and aren't a part of it. */
const GOES_ON =
  /^(?:and|for|on|of|at|please|pls|plz|thanks|thank|thx|ok|okay|but|so|remember|save|keep|store|dont|don't|by)\b/i

/** The secret as it was typed. It is never put right: where it could be meant otherwise, both are offered. */
function secretIn(typed: string): { secret: string; others: string[] } {
  const all = typed.trim()
  const quoted = /^(["'“‘`])([^]+)(["'”’`])$/u.exec(all)
  if (quoted) return { secret: quoted[2], others: [all] }
  const others: string[] = []
  let secret = all
  const split = /^(\S+)\s+([^]+)$/u.exec(all)
  if (split) {
    const goesOn = GOES_ON.test(split[2])
    secret = goesOn ? split[1] : all
    others.push(goesOn ? all : split[1])
  }
  const bare = secret.replace(/[.,;]+$/, "")
  if (bare && bare !== secret) others.unshift(bare)
  return {
    secret,
    others: [...new Set(others)].filter((one) => one !== secret),
  }
}

/** "pasword" counts as "password", if there is no proper one. Only ever one word, so a password is left alone. */
function withKey(text: string): string {
  if (pattern(`\\b${KEY}\\b`).test(text)) return text
  const joined = text.replace(/\bpass\s+word\b/i, "password")
  if (joined !== text) return joined
  const found = text
    .split(/\s+/)
    .find(
      (word) =>
        /^[a-z]{6,10}$/i.test(word) &&
        !/^passports?$/i.test(word) &&
        likeness(word.toLowerCase(), "password") > 0
    )
  return found ? text.replace(found, "password") : text
}

const NOT_A_SECRET =
  /^(?:what|whats|what's|which|this|that|it|here|there|where|who|how|one|same|wrong|right|not|saved|missing|please|now|again)$/i

type Parts = { name: string; typed: string; key: string }

/** The ways people say "my password for this is that". The first that fits is taken. */
function saidSecret(text: string): Parts | null {
  const take = (
    source: string,
    read: (groups: Record<string, string | undefined>) => Omit<Parts, "key">
  ): Parts | null => {
    const found = pattern(source).exec(text)
    if (!found) return null
    const parts = read(found.groups ?? {})
    return !parts.typed || NOT_A_SECRET.test(parts.typed.trim())
      ? null
      : { ...parts, key: found.groups?.key ?? "password" }
  }
  const key = `(?<key>${KEY})`
  return (
    // "xyz333 is my password for Goibibo", "save xyz333 as my Goibibo password"
    take(
      `^(?:.*?\\b${SAVE}\\s+)?(?<typed>\\S+)\\s+(?:is|as)\\s+(?:(?:my|the|our)\\s+)?(?<one>(?:\\S+\\s+){0,4}?)${key}(?:\\s+${FOR}\\s+(?<two>.+?))?[.!]?$`,
      ({ typed = "", one = "", two = "" }) => ({ typed, name: two || one })
    ) ??
    // "change my Goibibo password to xyz333", "I changed the password for Goibibo to xyz333"
    take(
      `\\b(?:change|changed|update|updated|set|reset)\\s+(?<one>(?:\\S+\\s+){0,6}?)${key}(?:\\s+(?:for|of|on)\\s+(?<two>.+?))?\\s+to\\s+(?<typed>.+)$`,
      ({ typed = "", one = "", two = "" }) => ({ typed, name: two || one })
    ) ??
    // "my password for Goibibo is xyz333"
    take(
      `\\b${key}\\s+${FOR}\\s+(?<name>[^:=]+?)${IS}(?<typed>.+)$`,
      ({ name = "", typed = "" }) => ({ name, typed })
    ) ??
    // "for Goibibo my password is xyz333"
    take(
      `\\b(?:for|on|at)\\s+(?<name>(?:(?!\\b(?:my|the)\\b)[^:=,]){1,60}?),?\\s+(?:and\\s+)?(?:my|the)\\s+${key}${IS}(?<typed>.+)$`,
      ({ name = "", typed = "" }) => ({ name, typed })
    ) ??
    // "my Goibibo password is xyz333", "my password is xyz333 for Goibibo"
    take(
      `^(?<lead>.*?)\\b${key}${IS}(?<typed>.+)$`,
      ({ lead = "", typed = "" }) => {
        const near = lead
          .split(/[,;\n]|\.\s/)
          .at(-1)!
          .replace(/^[^]*\b(?:my|the|our)\s/iu, "")
        if (bareName(near)) return { name: near, typed }
        const end = pattern(`^(\\S+)\\s+(?:for|on|at)\\s+(.+)$`).exec(typed)
        if (end) return { name: end[2], typed: end[1] }
        const earlier = pattern(`.*\\b(?:for|on|at|in)\\s+(.+)$`).exec(lead)
        return { name: earlier?.[1] ?? "", typed }
      }
    ) ??
    // "save Goibibo password xyz333", "Goibibo password xyz333"
    take(
      `^(?<save>.*?\\b${SAVE}\\s+)?(?<name>(?:\\S+\\s+){1,6}?)${key}\\s+(?<typed>\\S+)$`,
      ({ save, name = "", typed = "" }) => ({
        name,
        typed: save || /[\d!@#$%^&*_+=?]/.test(typed) ? typed : "",
      })
    )
  )
}

/** "username is ada", wherever it stands. Taken out, so the rest reads as if it wasn't there. */
function takeUsername(text: string) {
  const found =
    pattern(
      `(?:[,;]\\s*|\\s+|^)(?:(?:and|with)\\s+)?(?:(?:my|the)\\s+)?${USER}(?:\\s+(?:for|of|on)\\s+(?<name>[^:=,]+?))?${IS}(?<user>[^\\s,;]+)[,;]?(?:\\s+and\\b(?=\\s+(?:my\\s+|the\\s+)?${KEY}\\b))?`
    ).exec(text) ??
    pattern(
      `(?:[,;]\\s*|\\s+|^)${USER}\\s+(?<user>[^\\s,;]+)[,;]?(?:\\s+and)?(?=\\s+${KEY}\\b)`
    ).exec(text)
  if (!found) return { rest: text, username: "", name: "" }
  const { user = "", name = "" } = found.groups ?? {}
  const rest =
    `${text.slice(0, found.index)} ${text.slice(found.index + found[0].length)}`.trim()
  return { rest, username: user, name }
}

const ASKS =
  /\b(?:what|whats|what['’]s|wat|which|where|remind\s+me|(?:show|give|tell|get|find|send)\s+(?:me|my|the|us)|look\s*up|do\s+(?:i|you)\s+(?:have|know|remember)|did\s+i\s+save)\b|^(?:show|find|get|give|open|search)\b/iu
/** They ask too, unless something to save comes after them: "I forgot my password, the new one is…". */
const ALSO_ASKS =
  /\b(?:forgot|forgotten|forget|need|lost|can(?:no|['’]?)t\s+remember|don['’]?t\s+remember|log(?:ging)?\s*in(?:to)?|sign(?:ing)?\s*in(?:to)?)\b/iu

const wantIn = (text: string): Want =>
  pattern(
    `\\b(?:user\\s?name|user\\s?id|login\\s+id|login\\s+name|mail\\s+id|which\\s+e-?mail|what\\s+e-?mail)\\b`
  ).test(text) && !pattern(`\\b${KEY}\\b`).test(text)
    ? "username"
    : "secret"

const HIDES =
  /\b(?:number|no|code|codes|id|key|token|card|licen[cs]e|passport|aadhaar|aadhar|pan|ssn|combination|answer|seed|cvv|iban|ifsc)\b/i

function save(
  draft: Partial<Draft>,
  name: string,
  others: string[] = []
): Understood {
  const { name: tidy, written } = named(name)
  return {
    do: "save",
    draft: { ...EMPTY, ...draft, name: tidy },
    written,
    others,
  }
}

export function understand(typed: string): Understood {
  const text = withKey(typed.trim())
  if (!text) return { do: "unsure" }
  if (
    /^(?:please\s+)?(?:lock|close)(?:\s+(?:it|up|the\s+vault|my\s+vault|now|everything))*[.!]*$/i.test(
      text
    )
  )
    return { do: "lock" }
  if (
    /^(?:help|hi|hello|hey|what\s+can\s+you\s+do|how\s+(?:does|do)\s+(?:this|you|it)\s+work)[\s?.!]*$/i.test(
      text
    )
  )
    return { do: "help" }
  if (
    /^(?:(?:please|can\s+you|could\s+you)\s+)?(?:list|show|see|what|which|give)\b.*\b(?:all|everything|list|passwords|have\s+(?:you|i)\s+(?:saved|kept|stored)|do\s+you\s+(?:have|keep|know))\b(?!.*\bfor\b)/i.test(
      text
    ) ||
    /^(?:list|everything|all|passwords|my\s+passwords)[\s.!?]*$/i.test(text)
  )
    return { do: "list" }

  const make = pattern(
    `\\b(?:make|generate|create|suggest|invent|think\\s+of)\\s+(?:me\\s+)?(?:\\S+\\s+){0,3}?${KEY}(?:\\s+(?:for|on)\\s+(?<name>.+?))?[.!?]*$`
  ).exec(text)
  if (make) return { do: "make", name: named(make.groups?.name ?? "").name }

  const removing = pattern(
    `^(?:please\\s+|can\\s+you\\s+)?(?:delete|remove|erase|forget\\s+(?:about\\s+)?)\\s*(.+)$`
  ).exec(text)
  if (removing) return { do: "remove", words: removing[1] }

  const asks = ASKS.exec(text)
  const begins = pattern(`^(?:\\S+[,\\s]+){0,4}?${SAVE}\\b`).test(text)
  if (asks && !begins) return { do: "ask", words: text, want: wantIn(text) }

  const { rest, username, name: userName } = takeUsername(text)
  const said = saidSecret(rest)
  if (said) {
    const { secret, others } = secretIn(said.typed)
    const isWifi = /\bwi-?\s?fi\b/i.test(rest.replace(said.typed, ""))
    return save(
      {
        kind: isWifi ? "wifi" : /^pin/i.test(said.key) ? "pin" : "password",
        username,
        secret,
      },
      (bareName(said.name) && said.name) || userName || (isWifi ? "Wi-Fi" : ""),
      others
    )
  }

  // "Goibibo: ada@example.com / xyz333"
  const line =
    /^([^:/|]{2,60}?)\s*(?::|\s[-–]\s)\s*(\S+)\s*(?:[/|,]|\s)\s*(\S+)$/u.exec(
      text
    )
  if (line && !pattern(`\\b${KEY}\\b`).test(text))
    return save({ username: line[2], secret: line[3] }, line[1])

  if (ALSO_ASKS.test(text) && !begins)
    return { do: "ask", words: text, want: wantIn(text) }

  // "My passport number is M1234567"
  const order = pattern(
    `^(?:(?:hey|hi|ok|okay|so|please|can\\s+you|could\\s+you)[,\\s]+)*${SAVE}\\s*(?:this|that|it)?\\s*[:,]?\\s+(?<what>.+)$`
  ).exec(text)
  const what = order?.groups?.what ?? rest
  const fact = pattern(
    `^(?:(?:hey|hi|ok|okay|so)[,\\s]+)*(?:that\\s+)?${MY}\\s+(?<name>(?:\\S+\\s*){1,6}?)${IS}(?<typed>.+)$`
  ).exec(what)
  if (fact?.groups) {
    const { name = "", typed: value = "" } = fact.groups
    // "The spare key is under the red pot" tells where something is, and isn't a key itself.
    const isOne =
      value.trim().split(/\s+/).length <= 3 || /\bseed\b/i.test(name)
    if (HIDES.test(name) && isOne) {
      const { secret, others } = secretIn(value)
      return save({ kind: "secret", username, secret }, name, others)
    }
    return save({ kind: "note", note: what.trim() }, name)
  }
  if (order)
    return save(
      { kind: "note", note: what.trim() },
      what.split(/\s+/).slice(0, 5).join(" ")
    )
  return { do: "unsure" }
}

/** What someone typed, with the secret in it covered, for the conversation on the screen. */
export const covered = (text: string, secrets: string[]) =>
  secrets
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .reduce((said, secret) => said.replaceAll(secret, "••••••"), text)
