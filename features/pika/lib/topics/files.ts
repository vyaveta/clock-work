/** The PDFs and Word files someone talks to Pika about: opening one, asking about it, and how to set that up. */
import type { GuideId } from "../guides"
import {
  act,
  choose,
  GUESS,
  SURE,
  type Scene,
  type Understanding,
} from "../meaning"
import {
  matches,
  rawOf,
  readWords,
  textOf,
  trimWords,
  type Word,
} from "../text"
import { bare, title } from "../words"

const KINDS =
  "file|files|pdf|pdfs|document|documents|doc|docs|docx|word file|word files|word document|word documents|word doc"
/** What a file can also be called. With another of these words after it, it is part of the name: "my textbook pdf". */
const FILE = `(${KINDS}|paper|papers|ebook|textbook)`
const OWN = "(all my|all of my|my|the|this|that|these|those|our)"
const IN = "(in|inside|from|on|according to|based on)"

/** The page of one file, or of all of them. */
export const openFileId = (path: string) =>
  /^\/campaigns\/learning\/files\/([^/]+)/.exec(path)?.[1] ?? null

/** "lease.pdf" is a file called "lease", to the patterns. */
const withKinds = (words: Word[]): Word[] =>
  words.flatMap((word) => {
    const found = /^(.+)\.(pdf|docx?)$/.exec(word.text)
    return found
      ? [
          {
            raw: word.raw.slice(0, found[1].length),
            text: found[1],
          },
          { raw: found[2], text: found[2] },
        ]
      : [word]
  })

/** Which file was meant: "my lease pdf" is "lease". Undefined when no name was said: "this file", "my files". */
function nameOf(words: Word[] | undefined) {
  const name = rawOf(
    bare(
      trimWords(words ?? [], ["file", "called", "named"]),
      ...KINDS.split("|")
    )
  ).slice(0, 200)
  return name && !/^(it|this|that|them|these|those|page)$/i.test(name)
    ? name
    : undefined
}

const HOW =
  /^(how|where|show me how|tell me how|explain how|help me|teach me how|what do i need|steps|guide|is it possible|are you able|do you)\b/

const show = (topic: GuideId) => act({ do: "show_guide", with: { topic } })

/** "Can you read PDFs?" asks whether it can. "Can you read my lease?" asks for it, and is left alone. */
export const canPika = (words: Word[]): Understanding | null =>
  matches(
    words,
    `{x}? (can|could|do) (you|i|we) (read|open|understand|explain|summarize|summarise|handle|use|support|upload|add|give you|send you|talk to you about|talk with you about|ask you about|chat with|chat about) (a|an|any|some|long|whole|entire|pdf|word|multiple|several|more)? ${FILE}`
  ) && show("files")

/** Setting things up, step by step. */
export function guides(all: Word[], scene: Scene): Understanding | null {
  const words = withKinds(all)
  const said = textOf(words)

  if (
    matches(
      words,
      "(what is|whats|what are|what does|explain|tell me about|define) (a|an|the)? (vector database|vector databases|vector db|vector store|vectordb|rag|pgvector) (mean|for|used for)?"
    )
  )
    return choose(
      "A vector database can find text by what it means, and not only by its words. The text of your files is kept in one that is yours, and I look things up in it. Shall I show you how to make a free one?",
      [{ do: "show_guide", with: { topic: "neon" } }]
    )
  // It has to be made where it lives, so what Pika can do is show how.
  if (
    matches(
      words,
      "(make|create|build|setup|set up|get|get me|generate|start) (me)? (a|an|my|the|another)? (new|free|own)? (supabase|neon|postgres)? (vector|rag)? (database|databases|db|vectordb|vector store)"
    )
  )
    return show(/\bsupabase\b/.test(said) ? "supabase" : "neon")
  if (!HOW.test(said) || /^how (many|much|long|big|large)\b/.test(said))
    return null
  // Their own computer, which searches some job boards. "How do I upload a file from my computer?" isn't about that.
  if (
    /\b(connect|link|pair)\b.*\b(computer|laptop|pc)\b/.test(said) ||
    (/\b(computer|laptop|pc)\b/.test(said) &&
      /\b(jobs?|boards?|internshala|shine|naukri|indeed)\b/.test(said))
  )
    return show("computer")
  // "How do I add a Notion database step?" and "how do I save files to Drive?" are about something else.
  if (
    /\b(nodes?|steps? to|workflows?|canvas|notion|redis|sheets?|google|drive|assets?|pictures?|images?|emails?|slack|telegram|discord)\b/.test(
      said
    )
  )
    return null
  if (
    /\b(vector|vectordb|rag|pgvector|neon|databases?|db|connection (string|url)|postgres(ql)? url)\b/.test(
      said
    )
  )
    return show(/\bsupabase\b/.test(said) ? "supabase" : "neon")
  if (
    new RegExp(`\\b(${KINDS})\\b`).test(said) &&
    /\b(upload|add|give|send|put|read|talk|chat|ask|explain|use|work|works|open|get|discuss|analy[sz]e|summari[sz]e|understand)\b/.test(
      said
    ) &&
    // About one of them, and not about how it works: "how do I read my lease?" is still answered with the steps.
    !scene.canvas
  )
    return show("files")
  if (
    /\b(connect|add|get|set ?up|use|give you)\b.*\b(an|a|my|your|the|free)? ?(ai|ais|ai key|brain)$/.test(
      said
    )
  )
    return show("ai")
  return null
}

export function files(all: Word[], scene: Scene): Understanding | null {
  const words = withKinds(all)
  const one = openFileId(scene.path) !== null
  /** Without a word like "file" it could be about anything, so an AI does better if there is one. */
  const sure = new RegExp(` (${KINDS})( |$)`).test(` ${textOf(words)}`)
    ? SURE
    : GUESS

  const ask = (question: string, name: Word[] | undefined) => {
    const file = nameOf(name)
    return act(
      {
        do: "ask_files",
        with: {
          question: question.slice(0, 500),
          ...(file ? { file } : {}),
        },
      },
      sure
    )
  }
  const open = (
    name: Word[] | undefined,
    start?: "explain" | "points" | "quiz"
  ) => {
    const file = nameOf(name)
    return act(
      {
        do: "open_file",
        with: { ...(file ? { name: file } : {}), ...(start ? { start } : {}) },
      },
      sure
    )
  }
  const about = (topic: Word[], name: Word[] | undefined) =>
    `${nameOf(name) || one ? "What does it" : "What do my files"} say about ${rawOf(topic)}?`

  // Asking something that is in them.
  const says = matches(
    words,
    `(what|whats) (does|do|did|is) (${OWN.slice(1, -1)}|it)? {name}? (say|saying|tell me|write|mention) (about|on|regarding|concerning) {topic}`,
    `does ${OWN} {name} (say|mention|have|contain|cover) (anything|something)? (about|on)? {topic}`
  )
  if (says?.topic && (says.name || one))
    return ask(about(says.topic, says.name), says.name)
  const look = matches(
    words,
    `(ask|search|check|consult) ${OWN}? {name}? ${FILE} (for|about|on) {topic}`,
    `(look|look in|look into|look through|search in|search through|go through|find in) ${OWN}? {name}? ${FILE} (for|about) {topic}`,
    `(search|search for|find|find out|look for|look up|show me|get me) {topic} ${IN} ${OWN}? {name}? ${FILE}`
  )
  if (look?.topic) return ask(about(look.topic, look.name), look.name)
  const told = matches(
    words,
    `(ask|check in|check|find in|look up in|tell me from) ${OWN}? {name}? ${FILE} (whether|if|what|who|when|where|how|why|which) {rest}`
  )
  if (told?.rest) {
    const from = words.indexOf(told.rest[0]) - 1
    const isWhether = /^(whether|if)$/.test(words[from].text)
    return ask(
      isWhether
        ? `Does it say whether ${rawOf(told.rest)}?`
        : `${title(words.slice(from))}?`,
      told.name
    )
  }
  const within = matches(words, `{question} ${IN} ${OWN} {name}? ${FILE}`)
  if (
    within?.question &&
    within.question.length > 2 &&
    /^(what|whats|who|whos|when|where|how|why|which|is|are|does|do|did|can|must|should|explain|tell|list)$/.test(
      within.question[0].text
    )
  )
    return ask(`${title(within.question)}?`, within.name)

  // Being tested, the key points, or all of it explained.
  if (one) {
    const here = (start: "explain" | "points" | "quiz") =>
      act({ do: "open_file", with: { start } })
    if (matches(words, "(quiz|test|examine) me (on|about)? (this|it|that)?"))
      return here("quiz")
    if (
      matches(
        words,
        "(what are|whats|give me|list|show me|tell me)? (the)? (key|main|most important|important) (points|takeaways|ideas|facts)"
      )
    )
      return here("points")
    if (
      matches(
        words,
        "(explain|summarize|summarise|sum up|simplify) (this|it|that|this to me|it to me|all of it|everything)? (simply|to me)?",
        "(what is|whats) (this|it) about"
      )
    )
      return here("explain")
  }
  const quiz = matches(
    words,
    `(quiz|test|examine|question) me (on|about|with|from) ${OWN}? {name}? ${FILE}`
  )
  if (quiz) return open(quiz.name, "quiz")
  const points = matches(
    words,
    `(what are|whats|give me|list|show me|tell me|get me|pull out|extract)? (the)? (key|main|most important|important|big)? (points|point|takeaways|ideas|facts|highlights) (of|in|from) ${OWN}? {name}? ${FILE}`
  )
  if (points) return open(points.name, "points")
  const explain = matches(
    words,
    `(explain|summarize|summarise|sum up|break down|simplify|go through|go over|walk me through|take me through|read|read me|read out|help me understand|help me with|i dont understand) (me|to me)? ${OWN}? {name}? ${FILE} (to me|for me)? (simply|in simple words|in simple terms|in plain words|step by step)?`,
    `(give me|write|make) (a|an|the)? (short|quick|simple)? (summary|overview|explanation) (of|for) ${OWN}? {name}? ${FILE}`,
    `(what is|whats) ${OWN} {name}? ${FILE} (about|saying)`,
    `(tell me|talk to me) (more)? about ${OWN} {name}? ${FILE}`,
    `(study|learn|learn from|revise|revise from|study from) ${OWN} {name}? ${FILE}`
  )
  if (explain) return open(explain.name, "explain")
  const both = matches(
    words,
    `(open|show me|take) ${OWN}? {name}? ${FILE} and (explain|summarize|summarise|go through) (it|that|them) (to me|for me)?`
  )
  if (both) return open(both.name, "explain")

  // Saving the address of one that was made.
  if (
    !scene.canvas &&
    matches(
      words,
      "(add|save|store|use|link|connect|register|enter|paste|connect to) (my|a|an|another|the)? (new|own|free)? (vector|neon|postgres|supabase|pgvector)? (database|databases|db|vectordb|connection string|connection url|database url|db url)"
    )
  )
    return act({ do: "add_credential", with: { service: "VECTOR_DB" } })

  // With a canvas open, "add a document" is about its steps.
  if (
    !scene.canvas ||
    /^(upload|attach|import|give|send)$/.test(words[0]?.text ?? "")
  ) {
    const add = matches(
      words,
      `(upload|add|attach|import|drop|give you|send you|put in|bring in) (a|an|another|my|the|some|new|one more|more)? (new)? {name}? ${FILE} {rest}?`
    )
    if (add && !add.rest)
      return act({
        do: "open_page",
        with: { page: "/campaigns/learning/files" },
      })
    if (
      add?.rest &&
      /^(for you|to you|so you|and (explain|read|summari[sz]e|talk)|to (read|explain|talk|discuss|study|learn|ask))/.test(
        textOf(add.rest)
      )
    )
      return act({
        do: "open_page",
        with: { page: "/campaigns/learning/files" },
      })
  }

  const go = matches(
    words,
    `(open|open up|show|show me|go to|take me to|go back to|continue with|bring up|pull up) ${OWN}? {name} ${FILE}`,
    `(chat|talk|speak|discuss|lets talk|i want to talk) (to you|with you|with|to)? (about|with|to)? ${OWN}? {name}? ${FILE}`
  )
  // "Open my files" and "open the documents page" are the list.
  if (go) {
    const name = nameOf(go.name)
    return name && !/^(word|google|sent|new|all|other)$/i.test(name)
      ? open(go.name)
      : act({ do: "open_page", with: { page: "/campaigns/learning/files" } })
  }
  return null
}

/** The names a file goes by: "Lease_2026-final.pdf" is "lease 2026 final". */
export const fileNames = (name: string) => {
  const base = name.replace(/\.(pdf|docx)$/i, "")
  return [
    ...new Set(
      [base, base.replace(/[_\-–.()[\]]+/g, " "), name].map((text) =>
        textOf(readWords(text))
      )
    ),
  ].filter(Boolean)
}
