/**
 * Hides what looks like a password or a key in code, before it is kept or shown to an AI. Files that are made for them,
 * like .env, are never read at all (skip.ts). Every line stays where it is. Pure.
 */

export const HIDDEN = "•••hidden•••"

/** Keys that say what they are, wherever they stand. */
const KNOWN = new RegExp(
  [
    // OpenAI, Anthropic and OpenRouter. A class name like "sk-cube-grid" has no number in it.
    String.raw`\bsk-(?=[\w-]*\d)[\w-]{16,}`,
    // Stripe.
    String.raw`\b[spr]k_(?:live|test)_[A-Za-z0-9]{10,}`,
    String.raw`\bwhsec_[A-Za-z0-9+/=]{16,}`,
    // GitHub, GitLab, npm, Hugging Face, Groq, NVIDIA, Resend.
    String.raw`\bgh[pousr]_[A-Za-z0-9]{20,}`,
    String.raw`\bgithub_pat_\w{20,}`,
    String.raw`\bglpat-[\w-]{16,}`,
    String.raw`\b(?:npm|hf|gsk)_[A-Za-z0-9]{20,}`,
    String.raw`\bnvapi-[\w-]{20,}`,
    String.raw`\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{12,}`,
    // Google, AWS, Slack, SendGrid, Twilio, Telegram.
    String.raw`\bAIza[\w-]{30,}`,
    String.raw`\b(?:AKIA|ASIA)[A-Z0-9]{16}\b`,
    String.raw`\bxox[abeoprs]-[\w-]{10,}`,
    String.raw`\bSG\.[\w-]{16,}\.[\w-]{16,}`,
    String.raw`\b(?:AC|SK)[0-9a-f]{32}\b`,
    String.raw`\b\d{8,10}:AA[\w-]{30,}`,
    // A signed token.
    String.raw`\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}`,
  ].join("|"),
  "g"
)

/** The password in an address: "postgres://user:password@host". */
const IN_ADDRESS = /(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@"'`]+:)([^\s@/"'`]+)(?=@)/gi

/** A value written out after a name: `password: "…"`, `API_KEY = '…'`, `"token" => "…"`. */
const after = (names: string) =>
  new RegExp(
    String.raw`((?:${names})["'\]]?\s*(?::(?:\s*\w+\s*=)?|=>|=)\s*)(["'\`])([^"'\`\n]+)\2`,
    "gi"
  )
const PASSWORD = after("pass(?:word|wd|phrase)?|pwd")
const NAMED = after(
  "secret|token|credentials?|(?:api|private|access|secret|auth|encryption|signing)[-_]?key"
)

const PRIVATE_KEY =
  /(-----BEGIN [A-Z ]*PRIVATE KEY-----)([\s\S]*?)(-----END [A-Z ]*PRIVATE KEY-----)/g

/** What stands in place of a secret, or only talks about one. */
const STAND_IN =
  /\s|your|example|change[-_ ]?me|placeholder|x{4,}|\*{3,}|<[^>]*>|\.{3}|process\.env|environ|\$\{|\{\{|^[./]|^https?:/i
/** The name of a field, not what is in it. */
const FIELD =
  /^(?:(?:new|old|current|confirm|user|my)?[-_ ]?pass(?:word|wd)?|text|string|hidden|required|optional|true|false|null|none)$/i
/** A key has numbers or capitals in it. "access_token" is the name of one. */
const JUST_WORDS = /^(?:[a-z]+(?:[-_.:/][a-z]+)*|[A-Z]+(?:_[A-Z]+)*)$/

export function hideSecrets(text: string): { text: string; hidden: number } {
  let hidden = 0
  const hide = () => {
    hidden++
    return HIDDEN
  }
  const inPlace =
    (isHarmless: (value: string) => boolean) =>
    (whole: string, start: string, quote: string, value: string) =>
      value.includes(HIDDEN) || STAND_IN.test(value) || isHarmless(value)
        ? whole
        : `${start}${quote}${hide()}${quote}`
  const clean = text
    .replace(PRIVATE_KEY, (whole, start: string, key: string, end: string) =>
      // The lines after it keep their numbers.
      key.includes(HIDDEN)
        ? whole
        : `${start}${hide()}${"\n".repeat(key.split("\n").length - 1)}${end}`
    )
    .replace(KNOWN, hide)
    .replace(IN_ADDRESS, (whole, start: string, password: string) =>
      // One that everybody has on their own computer is no secret.
      STAND_IN.test(password) ||
      password === HIDDEN ||
      /^(?:postgres|password|root|admin|user|pass|secret|guest|\W.*)$/i.test(
        password
      )
        ? whole
        : start + hide()
    )
    .replace(
      PASSWORD,
      inPlace((value) => value.length < 4 || FIELD.test(value))
    )
    .replace(
      NAMED,
      inPlace((value) => value.length < 12 || JUST_WORDS.test(value))
    )
  return { text: clean, hidden }
}
