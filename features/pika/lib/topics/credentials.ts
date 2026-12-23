/** Saving a key: "add my Gemini key", "connect Telegram". */
import { act, ask, choose, type Understanding } from "../meaning"
import { CREDENTIAL_CHOICES, pick } from "../names"
import { matches, type Word } from "../text"
import { bare } from "../words"

const SECRET =
  "(credential|credentials|key|keys|api key|api keys|token|api token|bot token|access token|account|login|secret)"

export function credentials(words: Word[]): Understanding | null {
  const said = matches(
    words,
    `(add|create|new|open new|open a new|save|make|setup|connect|enter|store|register|link|put in|update|get) (a|an|another|my|the)? (new|free)? {service}? ${SECRET}`,
    `(add|create|new|save|make|setup|connect|enter|store|register|link) (a|an|another|my|the)? (new)? ${SECRET} (for|to|of|from) {service}`,
    `(how do i|where do i|where can i|how can i|how to) (get|find|add|make|create|save) (a|an|my|the)? {service}? ${SECRET}`,
    `(connect|link|integrate|hook up) (to|with)? (my|a|the)? {service} (bot|app)?`,
    "(add|create|new|save|connect) (a|an|another|my|the)? (new)? {service} webhook",
    // What is left of "I need a free Groq key".
    "(a|an) (new|free)? {service} (key|api key|token|api token)"
  )
  if (!said) return null
  const secret = words.some((word) =>
    /^(credentials?|keys?|tokens?|secret)$/.test(word.text)
  )
  if (!said.service) {
    if (!secret) return null
    return ask("Which service is it for?", {
      do: "add_credential",
      field: "service",
      with: {},
    })
  }
  const choices =
    words.at(-1)?.text === "webhook"
      ? CREDENTIAL_CHOICES.filter((item) => item.id.endsWith("_WEBHOOK"))
      : CREDENTIAL_CHOICES
  const match = pick(bare(said.service), choices)
  if (!match) {
    return secret
      ? ask("Which service is it for?", {
          do: "add_credential",
          field: "service",
          with: {},
        })
      : null
  }
  return "item" in match
    ? act({ do: "add_credential", with: { service: match.item.id } })
    : choose(
        "Which one?",
        match.between.map((item) => ({
          do: "add_credential",
          with: { service: item.id },
        }))
      )
}
