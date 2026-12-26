/** Words of code and of questions, so that "Where is login handled?" finds "handleLogin". Pure. */

/** Too common to tell one file from another: in questions, in English, and in most languages for code. */
const EMPTY = new Set(
  (
    "a an and are as at be been but by can could did do does for from get gets go got had has have how i if in into is it its " +
    "let like made make makes may me might more most must my no not of on one or other our out over so some such than that the " +
    "their them then there these they this those to up us use used uses using was we were what when where which who whom why " +
    "will with would you your about after all also any because before between both during each explain happen happens here just " +
    "me please show tell through until while work works working find part file files code codebase project app application " +
    "function functions class const let var return async await import export default new null true false undefined string number " +
    "boolean type types interface public private static void int self def none elif else try catch throw case switch break"
  ).split(" ")
)

/** Words that programs use for the same thing. Asked for one, the others count a little. */
const RELATED = [
  "login signin auth authenticate authentication authorize session password",
  "logout signout",
  "signup register registration",
  "user account member profile",
  "database db sql query prisma postgres mongo repository model schema table",
  "save store persist write insert update create add",
  "delete remove destroy drop",
  "payment pay billing checkout charge invoice subscription stripe order",
  "email mail smtp message notification notify",
  "api endpoint route router request handler controller",
  "error exception failure catch",
  "setting config configuration env option",
  "upload file storage bucket",
  "test spec",
  "start main entry boot init",
  "job queue worker cron schedule background",
  "run execute start launch trigger process",
  "send deliver dispatch notify",
  "load fetch read retrieve",
  "encrypt decrypt encryption decryption cipher crypto secret",
  "limit quota rate throttle",
  "language translate translation locale i18n",
  "image picture photo avatar",
  "price cost amount total",
  "sidebar menu nav navigation",
  "cache redis memo",
  "permission role access guard admin",
  "search find filter",
  "validate validation check verify",
  "ui component view page screen render",
].map((group) => group.split(" "))

/** A word without the end that only says how many or when: "payments" and "payment" are the same. */
export function stemOf(word: string): string {
  if (word.length < 5 || /\d/.test(word)) return word
  return word
    .replace(/(?:ies)$/, "y")
    .replace(/(?<=[a-z]{3}(?:s|x|z|ch|sh))es$/, "")
    .replace(/(?<=[a-z]{3}[^s])s$/, "")
    .replace(/(?<=[a-z]{4})(?:ing|ed)$/, "")
}

/** "getUserById" and "GET_USER_BY_ID" are "get", "user", "by", "id". */
export function splitName(name: string): string[] {
  return name
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => word.toLowerCase())
}

/** The words of a text, as they are kept: in small letters, without endings, each one once. */
export function wordsIn(text: string, most = 8000): string[] {
  const words = new Set<string>()
  for (const [name] of text.matchAll(/[\p{L}\p{N}_$-]+/gu)) {
    if (words.size >= most) break
    if (name.length > 80) continue
    const parts = splitName(name)
    for (const part of parts)
      if (
        part.length > 1 &&
        part.length <= 40 &&
        !/^\d{1,2}$/.test(part) &&
        !EMPTY.has(part)
      )
        words.add(stemOf(part))
    // The whole name too, for a question that has it in it.
    if (parts.length > 1 && parts.length < 7) words.add(parts.join(""))
  }
  return [...words].filter((word) => word.length <= 60)
}

export type Term = { word: string; weight: number }

/** What to look for to answer a question. */
export function termsOf(question: string): Term[] {
  const terms = new Map<string, number>()
  const add = (word: string, weight: number) =>
    terms.set(word, Math.max(terms.get(word) ?? 0, weight))
  for (const [name] of question.matchAll(/[\p{L}\p{N}_$-]+/gu)) {
    const parts = splitName(name)
    // A name out of the code is meant exactly.
    if (parts.length > 1) add(parts.join(""), 3)
    for (const part of parts) {
      if (part.length < 2 || EMPTY.has(part)) continue
      add(stemOf(part), 1)
      for (const group of RELATED)
        if (group.includes(part) || group.includes(stemOf(part)))
          for (const other of group) add(stemOf(other), 0.35)
    }
  }
  return [...terms].map(([word, weight]) => ({ word, weight })).slice(0, 60)
}
