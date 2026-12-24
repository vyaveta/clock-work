/** Languages to learn: "let's talk in Spanish", "quiz me on my French words", "review my Mandarin". */
import { languageCalled } from "@/features/languages/lib/catalog"
import { LANGUAGES_PAGE } from "@/features/languages/lib/pages"
import { act, type Understanding } from "../meaning"
import { matches, rawOf, textOf, trimWords, type Word } from "../text"
import { title } from "../words"

const WORDS =
  "(words|word list|vocabulary|vocab|flashcards|flash cards|cards|lessons)"
const SKILLS =
  "(tones|listening|speaking|pronunciation|sentences|reading|writing|characters)"

/** What can be asked of a language. Where something else is named than a language, it isn't about one. */
const ASKED: [part: "practice" | "talk" | undefined, ...patterns: string[]][] =
  [
    [
      "talk",
      "(talk|speak|chat|converse) (to|with)? (me|you)? (in)? {name} (to|with)? (me|you)?",
      "(have|start) (a|another)? (conversation|chat|talk) (with)? (me|you)? in {name}",
      "(practise|practice) (speaking|talking) (in)? {name}",
    ],
    [
      "practice",
      `(practise|practice|quiz me on|quiz me in|test me on|test me in) (my|some)? {name} ${WORDS}?`,
      `(practise|practice|train|work on|improve|quiz me on|test me on) (my|some)? {name} ${SKILLS}`,
    ],
    [
      undefined,
      `(open|show|show me|go to|study|learn|continue) (my|some)? {name} ${WORDS}`,
      `(review|revise) (my|some)? {name} ${WORDS}?`,
    ],
  ]

/** The name of a language, as it was written, where the words are one. */
export function languageIn(words: Word[] = []) {
  const name = trimWords(words, ["the"], ["language"])
  return (languageCalled(rawOf(name)) ?? languageCalled(textOf(name)))
    ? title(name)
    : null
}

export function languages(words: Word[]): Understanding | null {
  if (
    matches(
      words,
      "(learn|study|start|start learning|add|pick|choose|teach me) (a|another|some)? (new|foreign|second|different)? (language|languages)",
      "(what|which) languages (can|could|do) (i|you) (learn|study|teach|know|have)"
    )
  )
    return act({ do: "open_page", with: { page: LANGUAGES_PAGE } })

  for (const [part, ...patterns] of ASKED)
    // One by one: "Mandarin tones" fits as a name, too.
    for (const pattern of patterns) {
      const name = languageIn(matches(words, pattern)?.name)
      if (name)
        return act({
          do: "open_language",
          with: { name, ...(part ? { part } : {}) },
        })
    }
  return null
}
