/** Money: "I paid the dentist 500", "did I pay the rent for June?", "how do I keep track of payments?". */
import { act, GUESS, SURE, type Understanding } from "../meaning"
import { rawOf, textOf, trimWords, type Word } from "../text"

/** What they pay for this app, and payments as a step of a workflow, are somewhere else. */
const ELSEWHERE =
  /\b(workflows?|plan|pro|subscription|billing|upgrade|attention|when someone|stripe|polar)\b/

const PAID =
  /^(?:(?:i|ive|i have|we|weve|we have) )?(?:just |already |finally |also )*paid\b.+/
/** "Gave" and "sent" are only about money with an amount. */
const GAVE =
  /^(?:i|ive|i have|we|weve|we have) (?:just |already |finally |also )*(?:gave|given|sent|transferred|spent)\b.*\d/
const ADDING =
  /^(?:add|log|record|save|note|write down|note down|put down) (?:a |an |this |my |the |another )?(?:new )?(?:payment|expense)\b/
const ASKING =
  /^(?:(?:did|have|havent|didnt) (?:i|we) (?:already |ever |not )?(?:pay|paid)\b|when did (?:i|we) (?:last )?pay\b|when was (?:the )?last time (?:i|we) paid\b|how much (?:did|have|do|does|is|are|money|more)? ?(?:i|we|money|more|left)?.*\b(?:paid|pay|owe|spent|spend)\b|(?:what|who) (?:do|did) (?:i|we) (?:still )?(?:owe|pay)\b|which months? .*\b(?:paid|pay|rent)\b|is (?:the |my )?(?:\w+ )?rent paid\b)/
const HOW =
  /^(?:how (?:do|does|can|to)|explain|show me how|teach me how)\b.*(?:\b(?:track|log|record|write down|manage)\b.*\b(?:payments?|expenses|rent|money|paid|spending)\b|\bmoney (?:page |section |campaign |chat )?works?\b)/

/** `all`: what was said with its first and last words. */
export function money(words: Word[], all = words): Understanding | null {
  const said = textOf(words)
  if (ELSEWHERE.test(said)) return null
  if (HOW.test(said)) return act({ do: "show_guide", with: { topic: "money" } })
  const isSure = PAID.test(said) || ADDING.test(said) || ASKING.test(said)
  if (!isSure && !GAVE.test(said)) return null
  const about = rawOf(
    trimWords(
      all,
      ["hey pika", "hi pika", "ok pika", "okay pika", "pika", "please"],
      ["please", "pika"]
    )
  ).slice(0, 1000)
  return act({ do: "track_money", with: { about } }, isSure ? SURE : GUESS)
}
