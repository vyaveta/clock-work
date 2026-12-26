/** Code someone wants to understand: adding it, and how that works. */
import { act, type Scene, type Understanding } from "../meaning"
import { matches, textOf, type Word } from "../text"

const PAGE = "/campaigns/learning/codebases"

/** Words that mean a whole codebase, and can't be anything else in the app. */
const SURELY = /\b(code ?bases?|source code|repos?|repositor(y|ies))\b/
/** "The code" can also be one that was sent by email, or a step of a workflow. */
const OTHER =
  /\b(steps?|nodes?|workflows?|blocks?|github|gitlab|qr|promo|discount|coupon|verification|invite|login|sign ?in|pairing|computer|email|sms|phone)\b/
const SETUP =
  /\b(databases?|db|url|connection string|neon|supabase|postgres|api key|ai)\b/

const OWN = "(my|a|an|the|this|that|some|another|new|our|your|own)"
const CODE =
  "(codebase|codebases|code base|code bases|code|source code|repo|repos|repository|repositories)"

const isCode = (said: string) =>
  SURELY.test(said) || (/\bcode\b/.test(said) && !OTHER.test(said))

/** "How do codebases work?" and "Can you explain my code?" */
export function codeGuide(words: Word[]): Understanding | null {
  const said = textOf(words)
  if (!isCode(said) || OTHER.test(said) || SETUP.test(said)) return null
  const guide = act({ do: "show_guide", with: { topic: "codebases" } })
  if (
    matches(
      words,
      "(how|what) (do|does|are|is) (the|my)? (codebase|codebases|code base|code bases) (page|pages|tab|feature|part)? (work|for|do)?",
      "(tell me|explain|explain to me) (more)? (about|how) (the|my)? (codebases|code bases|codebases page) (work|works)?"
    )
  )
    return guide
  const asks = matches(
    words,
    `(how|how do i|how can i|how do you|how can you|show me how to|teach me how to|where do i|where can i|can you|could you|can i|do you|are you able to|is it possible to) {does} ${OWN}? ${OWN}? {name}? ${CODE} {rest}?`
  )
  return asks?.does &&
    /^(add|upload|give you|send you|share|explain|understand|read|draw|map|map out|analy[sz]e|visuali[sz]e|see how|get to know|learn|look at|look through|help me understand|make a (map|diagram|picture) of|make diagrams of|draw (a|the) (map|diagram|picture) of)$/.test(
      textOf(asks.does)
    ) &&
    // "Can you explain my code" with a name is about one of theirs, and is asked for.
    !asks.name
    ? guide
    : null
}

/** "Explain my codebase", "Draw a diagram of my code", "Upload a repo". The page is where that is done. */
export function codebases(words: Word[], scene: Scene): Understanding | null {
  const said = textOf(words)
  // With a canvas open, "the code" is that of a step.
  if (!isCode(said) || OTHER.test(said) || (scene.canvas && !SURELY.test(said)))
    return null
  return matches(
    words,
    `(upload|add|import|drop|attach|give you|send you|share|put in) ${OWN}? ${OWN}? {name}? ${CODE} {rest}?`,
    `(explain|understand|help me understand|i want to understand|go through|walk me through|take me through|analyze|analyse|read|draw|map|map out|visualize|visualise|sketch) (me)? ${OWN}? ${OWN}? {name}? ${CODE} (to me|for me)? (simply|step by step|in simple words|please)?`,
    `(draw|make|create|show|show me|give me|generate|get me) (me)? (a|an|the|some)? (diagram|diagrams|map|picture|drawing|overview) (of|for|from|about) ${OWN}? ${OWN}? {name}? ${CODE}`,
    `(show me|see|tell me|explain) how ${OWN}? ${OWN}? {name}? ${CODE} (works|work|fits together|is built|is organised|is organized)`
  )
    ? act({ do: "open_page", with: { page: PAGE } })
    : null
}
