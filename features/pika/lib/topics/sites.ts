/**
 * Websites in the live browser: "open decathlon.in and search for shirts", "the second one", "the cheapest one". Most
 * of what is said there is understood as on every other page, by topics/screen.ts.
 */
import type { Step } from "../commands"
import { act, GUESS, say, type Scene, type Understanding } from "../meaning"
import { labelsOf, type Control } from "../screen"
import { limitOf } from "../finds"
import { amountOf, ENGINES, productsOf, searchOpener } from "../site"
import { matches, rawOf, textOf, type Word } from "../text"

/** Names of files, which look like addresses: "open lease.pdf". */
const FILE =
  /\.(pdf|docx?|txt|md|jsx?|tsx?|mjs|py|rb|java|css|html?|json|ya?ml|csv|xlsx?|pptx?|png|jpe?g|gif|svg|webp|zip|net)$/i
const ADDRESS =
  /^(https?:\/\/)?([\p{L}\p{N}][\p{L}\p{N}-]*\.)+\p{L}{2,}(:\d+)?([/?#]\S*)?$/iu

/** What was said as an address: "nike.com", and "nike dot com". */
function addressIn(words: Word[] | undefined): string | null {
  if (!words) return null
  const said = rawOf(words).replace(/\s+dot\s+/gi, ".")
  return ADDRESS.test(said) && !FILE.test(said) ? said : null
}

/** "decathlon.in, amazon.in and www.nike.com": the shops in it. Null when there is anything else in it. */
export function shopsIn(said: string): string[] | null {
  const parts = said
    .split(/\s*(?:,|&|\band\b|\bor\b)\s*/i)
    .map((part) => part.replace(/\s+dot\s+/gi, ".").trim())
    .filter(Boolean)
  return parts.length > 0 &&
    parts.every((part) => ADDRESS.test(part) && !FILE.test(part))
    ? parts.slice(0, 3)
    : null
}

const APPS =
  /\b(workflows?|credentials?|templates?|automations?|runs?|jobs?|quests?|plans?|my files?)\b/i
const MONEY =
  "(?:(?:₹|€|£|¥|\\$|rs\\.?|inr|usd|eur|gbp)\\s*)?\\d[\\d.,]*\\s*k?(?:\\s*(?:₹|€|£|¥|\\$|rs|rupees|inr|usd|dollars|eur|euros?|gbp|pounds?|kr))?"
const UNTIL = new RegExp(
  `\\s+(?:for\\s+)?(?:under|below|less than|cheaper than|up to|within|at most|not more than|max(?:imum)?)\\s+(${MONEY})(?=\\s|$)`,
  "i"
)

/**
 * "Find a football shirt under ₹1,000 on decathlon.in", "compare yoga mats on a.in and b.in": looking in shops, and
 * not only opening one. Which of what they have is meant, an AI can tell better, so this is a guess where there is one.
 */
export function shopping(
  words: Word[],
  { isAdmin }: Scene
): Understanding | null {
  if (!isAdmin) return null
  const said = rawOf(words)
  const start =
    /^(find|search for|search|look for|get|show|compare)(?:\s+me)?\s+(?:(?:the\s+)?(cheapest|best)\s+|(?:an?|the|some|any)\s+)?/i.exec(
      said
    )
  if (!start) return null
  const [whole, verb, most = ""] = start
  let rest = said.slice(whole.length)
  const under = UNTIL.exec(rest)?.[1].trim()
  if (under) rest = rest.replace(UNTIL, "")
  let sites: string[] | null = null
  // The last "on": "a book on birds on amazon.in".
  for (const { index, 0: on } of [
    ...rest.matchAll(/\s+(?:on|at|from|in)\s+/gi),
  ].reverse()) {
    sites = shopsIn(rest.slice(index + on.length))
    if (!sites) continue
    rest = rest.slice(0, index)
    break
  }
  // A shop has no such word on it. An AI hears the whole sentence.
  const what = rest
    .replace(/^(this|the current|the latest) (season|year)(['’]?s)?\s+/i, "")
    .replace(/[\s,.?!]+$/, "")
    .slice(0, 120)
  const compares = /^compare$/i.test(verb) || Boolean(most)
  if (!what || APPS.test(what)) return null
  if (!(under && limitOf(under)) && !(sites && (compares || sites.length > 1)))
    return null
  return act(
    {
      do: "find_products",
      with: {
        what,
        ...(sites ? { sites } : {}),
        ...(under ? { under } : {}),
        ...(/^cheapest$/i.test(most) ? { cheapest: true } : {}),
      },
    },
    GUESS
  )
}

const OPEN =
  "(open|open up|go to|goto|visit|take me to|bring me to|navigate to|browse|browse to|launch|load|show me|show|start)"
const FIND = "(search|search for|look for|look up|find|find me)"
const ENTER: Step = { do: "press", with: { name: "enter" } }

/** Puts it in the search field, and sends it. */
const lookUp = (words: Word[]): Step[] => [
  {
    do: "fill_in",
    with: { field: "Search", text: rawOf(words).slice(0, 200) },
  },
  ENTER,
]
const all = (steps: Step[]): Understanding => ({
  kind: "do",
  steps,
  sure: 0.95,
})

const COUNTED =
  "first second third fourth fifth sixth seventh eighth ninth tenth".split(" ")
const THING =
  "(one|product|item|result|option|offer|article|thing|shirt|jersey|shoe|book|phone)"

/** One of these that was said by its place, or by its price. Null: nothing like that was said. */
function oneOf<T extends { price?: string }>(
  words: Word[],
  products: T[]
): T | null {
  const said = matches(
    words,
    `(open|click|click on|press|tap|tap on|choose|pick|select|show|show me|go to|take|see)? (the)? {which} ${THING}`,
    `(open|click|click on|press|tap|tap on|choose|pick|select|show me|go to) (the)? {which}`
  )?.which
  if (!said) return null
  const which = textOf(said)
  const cheap = /^(cheap|cheaper|cheapest|least expensive|lowest priced)$/
  const dear = /^(expensive|most expensive|more expensive|dearest|priciest)$/
  const place = which === "last" ? -1 : COUNTED.indexOf(which)
  if (place < 0 && which !== "last" && !cheap.test(which) && !dear.test(which))
    return null
  if (products.length < 2) return null
  let item = products.at(place)
  if (cheap.test(which) || dear.test(which)) {
    const sign = cheap.test(which) ? 1 : -1
    ;[item] = products
      .map((one) => ({ one, amount: amountOf(one.price) }))
      .filter(({ amount }) => amount !== null)
      .sort((a, b) => sign * (a.amount! - b.amount!))
      .map(({ one }) => one)
  }
  return item ?? null
}

/** One of what a shop shows. */
function product(words: Word[], controls: Control[]): Understanding | null {
  const item = oneOf(words, productsOf(controls))
  if (!item) return null
  const name = labelsOf(controls)[controls.indexOf(item)]
  return act({ do: "press", with: { name } })
}

const ENGINE_NAMES: [keyof typeof ENGINES, string][] = [
  ["google", "(google|google chrome)"],
  ["bing", "bing"],
  ["duckduckgo", "(duckduckgo|duck duck go)"],
]
const WEB =
  "(web|internet|whole web|url bar|address bar|url|browser's address bar)"

/** "Search for football boots on Google", "google football boots", "change the URL to nike.com". */
function onTheWeb(words: Word[]): Understanding | null {
  const change = matches(
    words,
    "(change|set|switch) (the)? (url|address|site|website) to {to}",
    "(type|put|enter) {to} (in|into) (the)? (url bar|address bar|url)"
  )?.to
  const address = addressIn(change)
  if (address) return act({ do: "open_site", with: { address } })
  for (const [engine, name] of ENGINE_NAMES) {
    const text = matches(
      words,
      `(search for|search|look up|look for|find) {text} (on|in|with|using) ${name}`,
      `(search|look on|look in) (on|in)? ${name} for {text}`
    )?.text
    if (text)
      return act({
        do: "search_web",
        with: { words: rawOf(text).slice(0, 200), engine },
      })
  }
  const plain =
    change ??
    matches(
      words,
      `(search for|search|look up|look for|find) {text} (on|in) (the)? ${WEB}`,
      `search (the)? ${WEB} for {text}`
    )?.text
  return plain
    ? act({
        do: "search_web",
        with: { words: rawOf(plain).slice(0, 200) },
      })
    : null
}

export function sites(words: Word[], scene: Scene): Understanding | null {
  if (!scene.isAdmin) return null
  const web = onTheWeb(words)
  if (web) return web
  // "Search decathlon.in for shirts", from anywhere.
  const both = matches(
    words,
    `${FIND} (for)? {text} (on|in|at) {site}`,
    `(search|look on|look in|look at) (on|in)? {site} for {text}`
  )
  const there = addressIn(both?.site)
  if (there && both?.text)
    return all([
      { do: "open_site", with: { address: there } },
      ...lookUp(both.text),
    ])
  const named = matches(
    words,
    `${OPEN} (the)? (site|website|page|web page)? {site} (website|site)?`,
    "{site}"
  )?.site
  const address = addressIn(named)
  if (address) return act({ do: "open_site", with: { address } })
  const unnamed = matches(
    words,
    `${OPEN} (the)? (website|site|web page) (of|for|called|from)? {name}`,
    `${OPEN} (the)? {name} (website|web site)`
  )?.name
  if (unnamed)
    return say(
      `What is its web address? For example: “open ${textOf(unnamed).replace(/[^\p{L}\p{N}]/gu, "") || "example"}.com”.`,
      GUESS
    )
  if (
    matches(
      words,
      "(close|stop|quit|exit|shut) (the|this|my)? (live)? (browser|website|web page|site)"
    )
  )
    return act({ do: "use_browser", with: { action: "close" } })
  if (
    matches(
      words,
      "(reload|refresh) (the|this)? (website|site|web page|browser)"
    )
  )
    return act({ do: "use_browser", with: { action: "reload" } })

  // Of what Pika has just shown, before what else the shop has.
  const found = scene.found && oneOf(words, scene.found)
  if (found) return act({ do: "open_product", with: { number: found.number } })

  if (!scene.site) return null
  if (
    matches(
      words,
      "(go)? back",
      "(go|take me) (back)? (to)? (the)? (previous|last) (page|screen|site|website)"
    )
  )
    return act({ do: "go_back", with: {} })
  if (matches(words, "(go)? forward (again|a page|one page)?"))
    return act({ do: "use_browser", with: { action: "forward" } })
  if (matches(words, "(reload|refresh) (it|page|the page|this page)?"))
    return act({ do: "use_browser", with: { action: "reload" } })

  const screen = scene.screen?.()
  const controls = screen?.controls ?? []
  const one = product(words, controls)
  if (one) return one

  const wanted = matches(
    words,
    `${FIND} (a|an|the|some|any)? {text} (here|on here|on this site|on this website|on this page|in this shop|in this store)?`
  )?.text
  // "Find my invoice workflows" is still about the app.
  if (
    !wanted ||
    /\b(workflows?|credentials?|templates?|automations?|my files?)\b/.test(
      textOf(wanted)
    )
  )
    return null
  // "Shirts in Adidas" can be about another shop, which an AI can tell better.
  const elsewhere = / (on|in|at|from) \S+$/i.test(rawOf(wanted))
  const here = (): Understanding => ({
    kind: "do",
    steps: lookUp(wanted),
    sure: elsewhere ? GUESS : 0.95,
  })
  if (!screen) return here()
  const canSearch =
    controls.some(({ kind, looksUp }) => kind === "field" && looksUp) ||
    searchOpener(controls)
  return canSearch
    ? here()
    : say("I can't find a search field on this page.", GUESS)
}
