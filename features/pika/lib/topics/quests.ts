/** Life Quests: "remind me to call mom at 5", "add a quest to apply for jobs every weekday", "help me plan my week". */
import { readQuickAdd } from "@/features/quests/lib/quick-add"
import { act, ask, GUESS, type Scene, type Understanding } from "../meaning"
import { matches, rawOf, textOf, trimWords, type Word } from "../text"

export const WHAT_TO_DO = "What do you want to get done?"
const WHAT_ABOUT = "What should I remind you of?"

const THING =
  "(quest|task|to do|todo|to do item|reminder|goal|habit|life quest|side quest|daily quest)"
const LIST =
  "(life)? (quests|quest list|quest log|to do list|todo list|to do|todo|to dos|todos|list|tasks|task list|reminders|goals)"

/** What it is for a workflow to look out for, or a question, and not something to do. */
const ELSEWHERE =
  /^(when|whenever|if|once|as soon as|every time|each time|that|which|who|why|how|where|list)\b/

const add = (what: Word[], scene: Scene, question: string): Understanding => {
  const said = rawOf(what).slice(0, 300)
  // The time doesn't matter here, only whether anything is left without the day.
  const isWhole = readQuickAdd(said, { today: scene.today, time: "00:00" })
  if (
    isWhole &&
    !/^(later|again|soon|something|it|this|that)$/.test(textOf(what))
  )
    return act({ do: "add_quest", with: { what: said } })
  return ask(question, {
    do: "add_quest",
    field: "what",
    with: isWhole || !said ? {} : { when: said.slice(0, 80) },
  })
}

function adding(words: Word[], scene: Scene): Understanding | null {
  const remind = matches(
    words,
    "(remind|remind me|give me a reminder|set me a reminder|send me a reminder|notify me|ping me|nudge me) (to|about|of|that i have to|that i need to|for)? {what}",
    "(dont|do not) (let me forget|forget) (to|about|that)? {what}",
    "remember (to|that i have to|that i need to) {what}"
  )
  if (remind?.what && !ELSEWHERE.test(textOf(remind.what)) && !isAsking(words))
    return add(remind.what, scene, WHAT_ABOUT)
  if (matches(words, "(remind me|set a reminder|add a reminder|new reminder)"))
    return ask(WHAT_ABOUT, { do: "add_quest", field: "what", with: {} })

  const quest = matches(
    words,
    `(add|create|make|set|start|new|give me|put down|write down|note down) (me)? (a|an|another|my|one more)? (new)? ${THING} (to|for|about|of|called|named|,)? {what}`,
    `(a|another|new)? ${THING} , {what}`,
    `(add|put|write|note|save|stick) {what} (to|on|onto|in|into) (my|the|your)? ${LIST}`
  )
  if (quest?.what && !ELSEWHERE.test(textOf(quest.what)))
    return add(quest.what, scene, WHAT_TO_DO)
  if (
    matches(
      words,
      `(add|create|make|set|start|new|give me|a|another) (me)? (a|an|another|my|one more)? (new)? ${THING}`
    )
  )
    return ask(WHAT_TO_DO, { do: "add_quest", field: "what", with: {} })
  return null
}

const TODAY = /\b(today|tonight|this morning|this afternoon|this evening)\b/
const QUEST_WORDS =
  /\b(quests?|to dos?|todos?|tasks|goals|reminders|xp|level am i|(my|quest) level)\b/

/** "What's on for today?", "how many quests do I have?", "what level am I?" */
function isAsking(words: Word[]) {
  const said = textOf(words)
    .replace(/^(remind|tell|read) me /, "")
    .replace(/^show me (?=what|how)/, "")
  if (
    !/^(what|whats|which|how many|how much|do i|have i|any|anything|is there|are there|am i|my level|my xp|my points)\b/.test(
      said
    )
  )
    return false
  // Learning, workflows and the rest have answers of their own.
  if (
    /\b(learn|study|studying|revise|review|date|day is|time|workflows?|runs?|page|files?)\b/.test(
      said
    )
  )
    return false
  return (
    QUEST_WORDS.test(said) ||
    (TODAY.test(said) &&
      /\b(on|due|do|planned|plan|left|up|have|happening|next|anything)\b/.test(
        said
      )) ||
    /\b(on|left on) my (list|plate)\b/.test(said)
  )
}

const LIFE =
  "(my|our) (whole|entire|daily|own|coming|next)? (life|day|days|week|weeks|weekend|month|year|time|future|goals|semester|term|school year|college|university|uni|studies|exams|summer|holiday|holidays|vacation|trip|move|wedding)"

/** Something bigger, that is talked about first. */
function planning(words: Word[], all: Word[]): Understanding | null {
  const about = () =>
    rawOf(
      trimWords(
        all,
        ["hey pika", "hi pika", "ok pika", "okay pika", "pika", "please"],
        ["please", "pika"]
      )
    ).slice(0, 1000)
  if (
    matches(
      words,
      `(plan|plan out|organise|organize|sort|sort out|structure|manage|fix|turn around|improve) (with me|for)? ${LIFE} {rest}?`,
      `(get|put|bring) (my|our) (life|days|week|stuff|things|act) (back)? (together|in order|organised|organized|on track|sorted|sorted out) {rest}?`,
      "(get|be|become|stay) (more|better)? (organised|organized) {rest}?",
      "(talk|chat|speak|vent|tell you|talk to you|talk with you|speak to you|speak with you) (to you|with you)? about (my|our) (life|day|week|problems|plans|goals|feelings|situation) {rest}?",
      "(talk|chat|speak|vent|tell you|talk to you|talk with you|speak to you|speak with you) (to you|with you)? about (whats|what is|whats been|what has been) going on {rest}?",
      "(make|create|build|write|give me) (me)? (a|my|some)? (plan for my life|life plan|quests|quest list|list of quests|to do list|todo list) {rest}?"
    )
  )
    return act({ do: "plan_life", with: { about: about() } })
  // An AI that is connected hears it out where they are.
  if (
    matches(
      words,
      "(im|i am|i feel|im feeling|i am feeling|ive been feeling|feeling) (so|very|really|totally|completely|a bit|a little|kind of|just|too)? (overwhelmed|stressed|stressed out|swamped|burned out|burnt out|disorganised|disorganized|behind on everything) {rest}?",
      "(i have|ive got|there is|theres) (so much|too much|a lot|so many things) (to do|going on|on my plate|on my mind|happening) {rest}?",
      "(i dont|i do not|dont) know (where|how) to (start|begin) (with my life|with all this|with everything)?"
    )
  )
    return act({ do: "plan_life", with: { about: about() } }, GUESS)
  return null
}

/** "Call the bank" as in "I finished calling the bank". A doubled letter doesn't matter where names are compared. */
export const doing = (title: string) =>
  title.replace(/^\p{L}+/u, (verb) => `${verb.replace(/(?<!e)e$/, "")}ing`)

function finishing(words: Word[]): Understanding | null {
  const done = matches(
    words,
    "(mark|tick|check|cross) (off)? (the|my)? (quest|task|to do|todo|goal|habit|step)? {name} (as|off as|to)? (done|finished|complete|completed|off)",
    "(tick|check|cross) off (the|my)? (quest|task|to do|todo|goal|habit|step)? {name}",
    "(complete|finish) (the|my)? (quest|task|to do|todo|goal|habit) {name}",
    "(complete|finish) (the|my)? {name} (quest|task|to do|todo|goal|habit)"
  )
  if (done?.name)
    return act({
      do: "finish_quest",
      with: { name: rawOf(done.name).slice(0, 160) },
    })
  const said = matches(
    words,
    "(i|ive|i have) (just|already|finally)? (did|done|finished|completed) (the|my)? {name}",
    "(im|i am)? (just|finally)? done with (the|my)? {name}"
  )
  return said?.name
    ? act(
        { do: "finish_quest", with: { name: rawOf(said.name).slice(0, 160) } },
        GUESS
      )
    : null
}

/** How it works, step by step. */
export function questGuide(words: Word[]): Understanding | null {
  const said = textOf(words)
  const isHow =
    /^(how (do|does|can|to|are|is)|explain|tell me (more )?about|show me how|teach me how|where (do|can) i)\b/.test(
      said
    ) || /^(what|whats) (is|are|does)?\s?(a |the )?(life )?quests?\b/.test(said)
  if (!isHow || /\b(database|databases|db|url|neon|supabase)\b/.test(said))
    return null
  return /\b(life )?quests?\b/.test(said) ||
    /\b(earn|get|collect) (more )?(xp|points|badges)\b|\blevel up\b/.test(said)
    ? act({ do: "show_guide", with: { topic: "quests" } })
    : null
}

/** `all`: what was said with its first words, like "help me". */
export function quests(
  words: Word[],
  scene: Scene,
  all = words
): Understanding | null {
  return (
    adding(words, scene) ??
    (isAsking(words) ? act({ do: "check", with: { what: "quests" } }) : null) ??
    planning(words, all) ??
    finishing(words)
  )
}

/** "I have to renew my passport", when it is nothing Pika can do: it can at least be remembered. */
export function wish(all: Word[], scene: Scene): Understanding | null {
  const said = matches(
    trimWords(all, ["hey pika", "pika", "please"], ["please", "pika"]),
    "(i need to|i have to|i must|i should|ive got to|i got to|i gotta|i still have to|i still need to) {what}"
  )
  if (!said?.what) return null
  const meant = add(said.what, scene, WHAT_TO_DO)
  return meant.kind === "do" ? { ...meant, sure: GUESS } : null
}
