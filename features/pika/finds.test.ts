import assert from "node:assert/strict"
import { beforeEach, describe, it } from "node:test"
import {
  LiveConnection,
  type Ask,
  type LiveState,
} from "@/features/live-browser/client/connection"
import { showSite } from "@/features/live-browser/client/current"
import type { SiteControl } from "@/features/live-browser/protocol"
import {
  findProducts,
  findsNow,
  forgetFinds,
  openProduct,
  showProducts,
} from "./client/finds"
import { openSite, ownHands, searchWeb, typeAddress } from "./client/site"
import {
  byFit,
  costsWithin,
  fits,
  limitOf,
  MOST_SHOWN,
  withoutChoices,
} from "./lib/finds"
import { chatPrompt, liveFunctions } from "./lib/prompt"
import { toScreen } from "./lib/site"
import type { Scene } from "./lib/meaning"
import { fill, understand } from "./lib/understand"

/** Whole tasks in shops: what fits, what is asked first, and what is shown. */

describe("what fits", () => {
  it("holds prices against a limit, in the same money only", () => {
    assert.deepEqual(limitOf("₹5,000"), { amount: 5000, currency: "INR" })
    assert.equal(limitOf("5k")?.amount, 5000)
    assert.equal(limitOf("cheap"), null)
    assert.ok(costsWithin("₹5,000", { under: "₹5,000" }))
    assert.ok(!costsWithin("₹5,001", { under: "₹5,000" }))
    assert.ok(!costsWithin("₹900", { over: "₹1,000", under: "₹5,000" }))
    assert.ok(!costsWithin("$60", { under: "₹5,000" }))
    assert.ok(costsWithin("$60", { under: "100" }))
    assert.ok(!costsWithin("free", {}))
  })

  it("goes by the words that say what it is", () => {
    assert.equal(
      fits("Real Madrid Home Shirt 26/27", "this season's real madrid shirts"),
      1
    )
    assert.equal(fits("Red scarf", "real madrid shirt"), 0)
    const all = [
      { name: "Madrid scarf", price: "₹100" },
      { name: "Real Madrid shirt, away", price: "₹3,000" },
      { name: "Real Madrid shirt", price: "₹2,000" },
      { name: "Kettle", price: "₹50" },
    ]
    assert.deepEqual(
      byFit(all, "real madrid shirt", true).map(({ price }) => price),
      ["₹2,000", "₹3,000"]
    )
  })
})

const scene = (more: Partial<Scene> = {}): Scene => ({
  path: "/browser",
  canvas: null,
  isAdmin: true,
  today: "2026-12-27",
  screen: () => ({ title: "Browser", over: null, problems: [], controls: [] }),
  ...more,
})
const steps = (said: string, where = scene()) => {
  const meant = understand(said, where)
  return meant.kind === "do" ? meant.steps : meant.kind
}

describe("what is said about finding things", () => {
  it("takes the shops and the limit out of a sentence", () => {
    for (const [said, meant] of Object.entries({
      "find this season's Real Madrid shirt under ₹5,000": {
        what: "Real Madrid shirt",
        under: "₹5,000",
      },
      "Find me a football shirt under 1000 rupees on decathlon.in and amazon.in please":
        {
          what: "football shirt",
          sites: ["decathlon.in", "amazon.in"],
          under: "1000 rupees",
        },
      "compare yoga mats on amazon.in and decathlon.in": {
        what: "yoga mats",
        sites: ["amazon.in", "decathlon.in"],
      },
      "find the cheapest running shoes on nike.com": {
        what: "running shoes",
        sites: ["nike.com"],
        cheapest: true,
      },
    }))
      assert.deepEqual(
        steps(said),
        [{ do: "find_products", with: meant }],
        said
      )
    for (const said of [
      "find running shoes on nike.com",
      "find my invoice workflows",
      "remind me to find a shirt under 500 tomorrow",
    ])
      assert.doesNotMatch(JSON.stringify(steps(said)), /find_products/, said)
  })

  it("goes to the address bar when it is about the web or another site", () => {
    const inShop = scene({ site: true })
    for (const [said, meant] of Object.entries({
      "search real madrid jersey in google": {
        do: "search_web",
        with: { words: "real madrid jersey", engine: "google" },
      },
      "search Real Madrid jersey in Google Chrome": {
        do: "search_web",
        with: { words: "Real Madrid jersey", engine: "google" },
      },
      "search the web for standing desks": {
        do: "search_web",
        with: { words: "standing desks" },
      },
      "search for a kettle in the address bar": {
        do: "search_web",
        with: { words: "a kettle" },
      },
      "change the url to adidas.co.in": {
        do: "open_site",
        with: { address: "adidas.co.in" },
      },
    }))
      assert.deepEqual(steps(said, inShop), [meant], said)
    // Another shop, by its name only: a guess, so an AI decides where there is one.
    const other = understand("search for shirts in adidas", {
      ...inShop,
      screen: () =>
        toScreen({ url: "https://a.example/", title: "A", controls: [SEARCH] }),
    })
    assert.ok(other.kind === "do" && other.sure < 0.95)
  })

  it("is only for admins", () => {
    for (const said of [
      "open decathlon.in",
      "search the web for kettles",
      "compare yoga mats on a.in and b.in",
    ])
      assert.doesNotMatch(
        JSON.stringify(steps(said, scene({ isAdmin: false }))),
        /open_site|search_web|find_products/,
        said
      )
    const view = {
      path: "/workflows",
      now: "",
      screen: "",
      workflow: null,
      workflows: [],
      plans: [],
      languages: [],
      files: [],
      file: null,
    }
    const names = /open_site|search_web|find_products|live browser|\/browser/
    assert.doesNotMatch(chatPrompt({ ...view, admin: false }), names)
    assert.doesNotMatch(JSON.stringify(liveFunctions(false)), names)
    assert.match(chatPrompt({ ...view, admin: true }), names)
  })

  it("keeps what is picked later out of the search, whatever it is", () => {
    for (const [what, choices, left] of [
      ["real madrid home jersey large", ["large"], "real madrid home jersey"],
      ["iPhone 17 256 GB black", ["256 GB", "black"], "iPhone 17"],
      ["office chair", ["grey", "with armrests"], "office chair"],
      ["large suitcase", undefined, "large suitcase"],
      ["black", ["black"], "black"],
    ] as const)
      assert.equal(withoutChoices(what, choices && [...choices]), left)
  })

  it("asks for a shop, and means what it just showed", () => {
    const wanted = {
      do: "find_products" as const,
      field: "sites",
      with: { what: "shirt" },
    }
    assert.equal(fill(wanted, "decathlon", scene()).kind, "ask")
    const filled = fill(wanted, "decathlon.in", scene())
    assert.deepEqual(filled.kind === "do" && filled.steps[0].with, {
      what: "shirt",
      sites: ["decathlon.in"],
    })
    const found = [
      { number: 7, price: "₹9" },
      { number: 8, price: "₹3" },
    ]
    for (const said of ["open the second one", "open the cheapest one"])
      assert.deepEqual(steps(said, scene({ site: true, found })), [
        { do: "open_product", with: { number: 8 } },
      ])
  })
})

/* Two shops, stood in for. */

const link = (name: string, price: string, to: string): SiteControl => ({
  ref: `1.0.${name}`,
  kind: "link",
  name,
  within: "",
  inView: true,
  goes: true,
  price,
  to,
})
const SEARCH: SiteControl = {
  ref: "1.0.search",
  kind: "field",
  name: "Search",
  within: "",
  inView: true,
  looksUp: true,
}
const STOCK: Record<string, SiteControl[]> = {
  "a.example": [
    link("Real Madrid shirt", "₹4,999", "https://a.example/1"),
    link("Real Madrid shirt, signed", "₹45,000", "https://a.example/2"),
    link("Kettle", "₹500", "https://a.example/3"),
    link("Real Madrid shirt trap", "₹10", "javascript:alert(1)"),
  ],
  "b.example": [
    link("Real Madrid shirt, away", "₹3,499", "https://b.example/1"),
    link("Black shirt", "₹199", "https://b.example/2"),
  ],
  "dear.example": [
    link("Real Madrid shirt", "₹9,000", "https://dear.example/1"),
  ],
}
let asked: string[]
let site: string
let searched: boolean
let onAsk: (ask: Ask) => void
/** Sites that don't answer. The one before stays then. */
let silent: string[]
/** What the page of a product has. */
let page_: SiteControl[]

beforeEach(() => {
  Object.assign(globalThis, {
    window: {
      location: { pathname: "/browser" },
      matchMedia: () => ({ matches: false }),
    },
    document: { body: { style: {} } },
  })
  forgetFinds()
  ownHands()
  asked = []
  site = "a.example"
  searched = false
  onAsk = () => {}
  silent = []
  page_ = []
  const connection = new LiveConnection()
  const page = () => ({
    url: `https://${site}/`,
    title: site,
    loading: false,
    back: false,
    forward: false,
  })
  const state = () => {
    connection.state = {
      ...connection.state,
      phase: "open",
      page: page(),
    } as LiveState
  }
  state()
  connection.ask = async (ask) => {
    onAsk(ask)
    const look = () => ({
      url: page().url,
      title: site,
      controls: [SEARCH, ...page_, ...(searched ? (STOCK[site] ?? []) : [])],
    })
    if (ask.t === "look") return { t: "done", id: 1, look: look() }
    if (ask.t === "open") {
      asked.push(`open ${ask.to}`)
      if (silent.some((host) => ask.to.includes(host)))
        return {
          t: "done",
          id: 1,
          problem: "failed",
          says: "It doesn't answer.",
        }
      site = new URL(/^https?:/.test(ask.to) ? ask.to : `https://${ask.to}`)
        .hostname
      searched = false
      state()
    } else if (ask.t === "use") {
      asked.push(`${ask.how} ${ask.text || ask.ref}`.trim())
      if (ask.how === "enter") searched = true
    }
    return { t: "done", id: 1, look: look() }
  }
  showSite({ connection, open: () => {} })
})

const WANTED = {
  what: "real madrid shirt",
  sites: ["a.example", "b.example"],
  under: "₹5,000",
}
const SAID = "real madrid shirt on a.example and b.example"
const go = () => {}

describe("looking in shops", () => {
  it("searches each, and shows what fits with a link", async () => {
    const notes: string[] = []
    const { finds, waiting } = await findProducts(
      WANTED,
      { asked: { note: (text) => notes.push(text) } },
      go
    )
    assert.deepEqual(notes, ["Looking on a.example…", "Looking on b.example…"])
    assert.deepEqual(
      finds?.map(({ address }) => address),
      ["https://a.example/1", "https://b.example/1"]
    )
    assert.ok(waiting?.for === "choice" && waiting.shown)
    assert.deepEqual(
      asked.filter((ask) => /^(open|enter)/.test(ask)),
      ["open a.example", "enter", "open b.example", "enter"]
    )
  })

  it("asks once, for all of it, when an AI thought of the shops", async () => {
    const reader = "Gemini"
    const first = await findProducts(
      WANTED,
      { asked: { reader, said: "find me a shirt" } },
      go
    )
    const question = "Look for “real madrid shirt” on a.example and b.example?"
    assert.equal(first.asks?.question, question)
    assert.deepEqual(asked, [], "nothing goes to a shop before the yes")
    const other = await findProducts(
      { ...WANTED, what: "my secrets" },
      { asked: { reader, said: "", agreed: question } },
      go
    )
    assert.ok(other.asks, "that yes was for something else")
    const done = await findProducts(
      WANTED,
      { asked: { reader, said: "", agreed: question } },
      go
    )
    assert.match(done.tell!, /₹4,999, a\.example/)
    assert.doesNotMatch(done.tell!, /https:|45,000|Kettle|trap/)
    assert.equal(done.otherwise?.do, "show_products")
  })

  it("drops what an AI hangs on to the name of a shop", async () => {
    await findProducts(
      { ...WANTED, sites: ["https://a.example/?q=secret"] },
      { asked: { reader: "Gemini", said: SAID } },
      go
    )
    assert.equal(asked[0], "open a.example")
  })

  it("says what costs too much, and what an AI gets wrong", async () => {
    const none = await findProducts(
      { ...WANTED, sites: ["dear.example"] },
      { asked: {} },
      go
    )
    assert.ok(none.failed)
    assert.match(
      none.say,
      /nothing like it under ₹5,000\. The closest is .+₹9,000/
    )
    assert.ok(showProducts({ picks: [{ number: 999_999 }] }).failed)
    const { tell } = await findProducts(
      WANTED,
      { asked: { reader: "Gemini", said: SAID } },
      go
    )
    const number = Number(/^(\d+)\. /m.exec(tell!)![1])
    const shown = showProducts({
      picks: [{ number, why: "Fits" }, { number }, { number: 999_999 }],
    })
    assert.deepEqual(
      shown.finds?.map(({ price, why }) => [price, why]),
      [["₹4,999", "Fits"]]
    )
    assert.ok(shown.finds!.length <= MOST_SHOWN)
  })

  it("opens one of them, until something else was done there", async () => {
    const { finds } = await findProducts(WANTED, { asked: {} }, go)
    assert.equal(findsNow()?.length, 2)
    await openProduct(finds![1].number, { asked: {} }, go)
    assert.equal(asked.at(-1), "open https://b.example/1")
    assert.equal(findsNow()?.length, 2, "the first one can still be opened")
    ownHands()
    assert.equal(findsNow(), null)
    forgetFinds()
    assert.ok((await openProduct(finds![0].number, { asked: {} }, go)).failed)
  })

  it("never takes the site before for one that doesn't answer", async () => {
    silent = ["adidas"]
    const opened = await openSite("adidas.co.in", { asked: {} }, go)
    assert.ok(opened.failed)
    assert.match(opened.say, /The browser still shows a\.example\./)
    asked = []
    const { failed, say } = await findProducts(
      { what: "shirt", sites: ["adidas.co.in"] },
      { asked: {} },
      go
    )
    assert.ok(failed)
    assert.match(say, /doesn't answer.*still shows a\.example/)
    assert.deepEqual(asked, ["open adidas.co.in"], "it searched nowhere else")
  })

  it("searches the web, and offers another way when that is refused", async () => {
    const reader = "Gemini"
    const words = "running shoes"
    const way = { asked: { reader, said: "running shoes in Google" } }
    await searchWeb({ words, engine: "google" }, way, go)
    assert.equal(
      asked[0],
      "open https://www.google.com/search?q=running%20shoes"
    )
    const other = await searchWeb({ words: "my secrets" }, way, go)
    assert.equal(other.asks?.question, "Search DuckDuckGo for “my secrets”?")
    silent = ["google"]
    const refused = await searchWeb({ words, engine: "google" }, way, go)
    assert.deepEqual(refused.waiting?.for === "yes" && refused.waiting.steps, [
      { do: "search_web", with: { words, engine: "duckduckgo" } },
    ])
    await typeAddress("b.example", { asked: {} }, go)
    assert.equal(asked.at(-1), "open b.example")
  })

  it("picks on the product's page what was asked for, for anything", async () => {
    const thing = (kind: SiteControl["kind"], name: string, more = {}) => ({
      ...SEARCH,
      ref: `1.0.${name}`,
      looksUp: undefined,
      kind,
      name,
      ...more,
    })
    const { finds } = await findProducts(
      { ...WANTED, choices: ["256 GB", "Black", "Large"] },
      { asked: {} },
      go
    )
    page_ = [
      thing("choice", "128 GB"),
      thing("choice", "256 GB"),
      thing("list", "Colour", { options: ["White", "Black"], value: "White" }),
      thing("choice", "L"),
    ]
    asked = []
    const { number } = finds![0]
    const { say } = await openProduct(number, { asked: {} }, go)
    assert.deepEqual(asked.slice(1), ["press 1.0.256 GB", "fill Black"])
    assert.match(say, /“Large” is for you to pick there/)
    // An AI can tell that "L" is what they mean, so it goes on there.
    const { goesOn, tell } = await openProduct(
      number,
      { asked: { reader: "Gemini", said: "" } },
      go
    )
    assert.ok(goesOn && /They want “256 GB”, “Black” and “Large”/.test(tell!))
  })

  it("stops at once, and goes to no other shop", async () => {
    const stop = new AbortController()
    onAsk = (ask) => {
      if (ask.t === "use") stop.abort()
    }
    const { over, finds } = await findProducts(
      WANTED,
      { asked: {}, signal: stop.signal },
      go
    )
    assert.ok(over && !finds)
    assert.ok(!asked.includes("open b.example"))
  })
})
