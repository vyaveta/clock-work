/** Understanding what a question about a file is after, before looking for the passages. No AI is needed for it. */
import { titleKey, type Section } from "./document"

const list = (words: string) => new Set(words.split(" "))

/** Words that say nothing about the subject. The rest of a language's small words sort themselves out by being everywhere. */
const SMALL = list(
  "a about after all also am an and any are as at be been before being but by can could did do does doing done for from get had has have having he her here him his how i if in into is it its just let like me my no nor not now of off on one only or other our out over own please she should so some such than that the their them then there these they this those through to too under up us very was we were what when where which while who whom whose why will with would you your im its dont doesnt cant isnt whats thats"
)

/** Words about the file, or about how to answer, and not about what is in it. */
const ABOUT_FILE = list(
  "tl dr tldr explain explains explained explanation summary summaries summarize summarise summarized summarised overview document documents file files pdf docx doc word page pages text chapter chapters section sections part parts paragraph paper book report article say says said saying mean means meaning tell show give list find main key point points idea ideas important simply simple simpler easy easier quiz quizzes test exam question questions answer answers ask example examples more less detail details short shorter shortly long longer brief briefly whole entire everything anything something thing things read understand help know learn teach describe talk again another further continue go pika takeaway takeaways topic topics subject gist content contents cover covers covered mention mentions mentioned write written author"
)

export const wordsIn = (question: string): string[] => [
  ...new Set(
    (
      question
        .normalize("NFC")
        .toLowerCase()
        // "don't" says nothing, "it's" is "it". Any other apostrophe splits a word, as it does in Postgres.
        .replace(/\p{L}+n['’]t(?!\p{L})/gu, " ")
        .replace(/['’](?:s|re|ve|ll|d|m)(?!\p{L})/gu, " ")
        .match(/[\p{L}\p{M}\p{N}]+(?:[.,]\p{N}+)*/gu) ?? []
    ).filter((word) => word.length > 1 || /[\p{N}\p{Lo}]/u.test(word))
  ),
]

/** What a question is about: "How do I cancel the contract?" is about "cancel" and "contract". */
export const subjectOf = (question: string) =>
  wordsIn(question).filter((word) => !SMALL.has(word) && !ABOUT_FILE.has(word))

/** One word to look for, as Postgres takes it, or a piece of text for languages that put no spaces between words. */
export type Term = { query: string | null; part: string | null }

/** Written without spaces, so a word can be anywhere inside a line. */
const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u

/** What the forms of a word have in common: "cancelled", "cancelling" and "cancellation" all start with "cancel". */
function starts(word: string): string[] {
  const cut = (count: number, end = "") => word.slice(0, -count) + end
  /** "runn" from "running" is "run". */
  const single = (stem: string) =>
    /([bcdfghjklmnpqrtvz])\1$/.test(stem) ? stem.slice(0, -1) : stem
  if (/(?:ies|ied)$/.test(word) && word.length > 4)
    return [cut(3, "y"), cut(3, "i")]
  if (/ations?$/.test(word) && word.length > 8)
    return [single(word.replace(/ations?$/, ""))]
  if (/ing$/.test(word) && word.length > 5) {
    const stem = single(cut(3))
    return stem.length > 3 ? [stem] : [stem + "e", stem + "i", stem]
  }
  if (/ed$/.test(word) && word.length > 4) {
    const stem = single(cut(2))
    return stem.length > 3 ? [stem] : [cut(1), cut(2)]
  }
  if (/(?:s|x|z|ch|sh)es$/.test(word)) return [cut(2)]
  if (/[^sui]s$/.test(word) && word.length > 3) return [cut(1)]
  if (/ly$/.test(word) && word.length > 5) return [cut(2)]
  return [word]
}

/**
 * Looks for a word in a text, in lower case, and says where it is. -1: it isn't there. `words` are the text's own.
 * It takes the same forms of a word as the search does.
 */
export function finderOf(
  word: string
): (words: string[], text: string) => number {
  if (UNSPACED.test(word)) {
    const signs = [...word]
    const pairs = signs.slice(1).map((sign, index) => signs[index] + sign)
    return (_, text) =>
      [word, ...pairs]
        .map((part) => text.indexOf(part))
        .find((place) => place >= 0) ?? -1
  }
  const forms = /\p{N}/u.test(word) || word.length < 4 ? null : starts(word)
  return (words, text) => {
    const found = words.find((item) =>
      forms ? forms.some((form) => item.startsWith(form)) : item === word
    )
    return found === undefined ? -1 : Math.max(0, text.indexOf(found))
  }
}

const quoted = (word: string) => `'${word.replace(/['\\]/g, "")}'`

export function termsOf(words: string[]): Term[] {
  return words.slice(0, 24).flatMap((word): Term[] => {
    if (UNSPACED.test(word)) {
      // Every two signs next to each other, which is what a word mostly is.
      const signs = [...word]
      if (signs.length < 3) return [{ query: null, part: word }]
      return signs
        .slice(0, 20)
        .slice(1)
        .map((sign, index) => ({ query: null, part: signs[index] + sign }))
    }
    // "1,150" is kept as two numbers, one after the other. "3.2" is one.
    if (/\p{N}/u.test(word))
      return [{ query: word.split(",").map(quoted).join(" <-> "), part: null }]
    if (word.length < 4) return [{ query: quoted(word), part: null }]
    return [
      {
        query: starts(word)
          .map((start) => `${quoted(start)}:*`)
          .join(" | "),
        part: null,
      },
    ]
  })
}

/** The pages a question names: "what does page 12 say", "pages 3 to 5". */
export function pagesIn(question: string): number[] {
  const pages = new Set<number>()
  const named =
    /(?:^|[^\p{L}])(?:pages?|pp?\.?|seiten?|p[áa]ginas?|страниц\p{L}*)\s*(\d{1,4})(?:\s*(-|–|to|until|through|bis|a|and|or|&|,|und|y|и)\s*(\d{1,4}))?/giu
  for (const [, first, between, second] of question.matchAll(named)) {
    const from = Number(first)
    pages.add(from)
    if (!second) continue
    const to = Number(second)
    if (/^(?:and|or|&|,|und|y|и)$/i.test(between)) pages.add(to)
    else
      for (let page = from; page <= to && pages.size < 20; page++)
        pages.add(page)
  }
  return [...pages].filter((page) => page > 0).slice(0, 20)
}

const numberFirst = (title: string) =>
  /^\W*(?:chapter|section|article|part|clause|appendix|kapitel|cap[ií]tulo)?\s*(\d+(?:\.\d+)*|[ivxlc]+\b|[a-h]\b)/i
    .exec(title)?.[1]
    ?.toLowerCase()

/** The sections a question names: "section 3.2", "chapter 4", "the introduction". */
export function sectionsIn(question: string, sections: Section[]): Section[] {
  const numbers = [
    ...question.matchAll(
      /(?:chapter|section|article|part|clause|appendix|kapitel|cap[ií]tulo|§)\s*(\d+(?:\.\d+)*|[ivxlc]+\b|[a-h]\b)/giu
    ),
  ].map(([, number]) => number.toLowerCase())
  const asked = ` ${titleKey(question)} `
  return sections
    .filter(({ title }) => {
      const number = numberFirst(title)
      if (number && numbers.includes(number)) return true
      // The whole title, without its number: a heading like "Costs" is also just a word, and then finds itself.
      const words = titleKey(title).replace(/^(?:\d+ )+/, "")
      return (
        words.length > 3 &&
        (words.includes(" ") ||
          /^(introduction|abstract|conclusions?|summary|preface|references|glossary|appendix|methods?|results|discussion)$/.test(
            words
          )) &&
        asked.includes(` ${words} `)
      )
    })
    .slice(0, 3)
}

const WHOLE =
  /\b(summar\w+|overview|key points|main (?:points?|ideas?|message)|takeaways?|gist|tl;?dr|in short|quiz me|test me|whole|entire|everything|explain (?:it|this|everything|(?:the|my|this) (?:file|document|pdf|book|paper|report|article|text|contract)))\b|\bwhat(?:['’]?s| is| are) (?:it|this|these|(?:the|my|this|these) (?:files?|documents?|pdfs?|books?|papers?|reports?|articles?|texts?)) (?:all )?about\b/i

/** It is about the file as a whole, so passages from all over it are needed, and not the ones that match. */
export const isAboutAll = (question: string) =>
  WHOLE.test(question) && subjectOf(question).length === 0

const POINTS_BACK =
  /^\W*(?:and|but|or|so|then|what about|how about|und|oder|aber|et|mais|y|pero|e|ma|и|а)\s|(?<!\p{L})(?:its|their|theirs|his|her|hers|him|them|they|he|she|those|the same|(?:that|this|the other) one)(?!\p{L})/iu

/**
 * "And why?" and "its door code?" make no sense alone: what was asked before says what they are about. A question with
 * several words of its own does, also when it has a "they" in it.
 */
export function needsContext(question: string) {
  const words = subjectOf(question).length
  return words < 2 || (words < 3 && POINTS_BACK.test(question))
}
