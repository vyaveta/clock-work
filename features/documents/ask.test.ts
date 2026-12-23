import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { cited, citesIn, ownLinksOnly, withoutCites } from "./lib/cite"
import type { Section } from "./lib/document"
import { excerptText, fitting, markSource, markWords } from "./lib/excerpt"
import { filePrompt } from "./lib/prompt"
import {
  isAboutAll,
  needsContext,
  pagesIn,
  sectionsIn,
  subjectOf,
  termsOf,
  wordsIn,
} from "./lib/question"
import {
  byWords,
  choose,
  clearest,
  fuse,
  sizeOf,
  spread,
  under,
  type Place,
  type Spot,
} from "./lib/rank"
import {
  countedPages,
  fileLimitsFor,
  filesProblem,
  pagesProblem,
  roomLeftText,
} from "./limits"

describe("what a question about a file is after", () => {
  const terms = (question: string) =>
    termsOf(subjectOf(question)).map(({ query, part }) => query ?? part)

  it("looks for the words that say something", () => {
    assert.deepEqual(subjectOf("How do I cancel the contract?"), [
      "cancel",
      "contract",
    ])
    assert.deepEqual(
      subjectOf("Can you explain what's on this page to me?"),
      []
    )
    assert.deepEqual(
      subjectOf("What does the author say about O'Brien's dog"),
      ["brien", "dog"]
    )
    assert.deepEqual(subjectOf("I don't understand photosynthesis"), [
      "photosynthesis",
    ])
    assert.deepEqual(wordsIn("Version 3.2, or 1,150 €?"), [
      "version",
      "3.2",
      "or",
      "1,150",
    ])
  })

  it("finds a word in its other forms", () => {
    const start = (word: string) => termsOf([word])[0].query
    assert.equal(start("cancelled"), "'cancel':*")
    assert.equal(start("cancellation"), "'cancel':*")
    assert.equal(start("deposits"), "'deposit':*")
    assert.equal(start("policies"), "'policy':* | 'polici':*")
    assert.equal(start("running"), "'rune':* | 'runi':* | 'run':*")
    assert.equal(start("basis"), "'basis':*")
    assert.equal(start("process"), "'process':*")
    assert.equal(start("dog"), "'dog'")
    assert.deepEqual(terms("Kündigung des Vertrags"), [
      "'kündigung':*",
      "'des'",
      "'vertrag':*",
    ])
    assert.deepEqual(terms("price 1,150 in 3.2"), [
      "'price':*",
      "'1' <-> '150'",
      "'3.2'",
    ])
    assert.deepEqual(terms("風力発電"), ["風力", "力発", "発電"])
  })

  it("lets nothing through that Postgres could trip over", () => {
    for (const { query } of termsOf(
      wordsIn("a'b\\c ':* & | !(x) <-> '' \"q\"")
    ))
      assert.match(query!, /^('[\p{L}\p{N}.]+'(:\*)?( \| | <-> )?)+$/u)
  })

  it("sees which pages are meant", () => {
    assert.deepEqual(pagesIn("what does page 12 say"), [12])
    assert.deepEqual(pagesIn("compare pages 3 and 7"), [3, 7])
    assert.deepEqual(pagesIn("read pages 3-6 to me"), [3, 4, 5, 6])
    assert.deepEqual(pagesIn("Was steht auf Seite 4?"), [4])
    assert.deepEqual(pagesIn("p. 9"), [9])
    assert.deepEqual(pagesIn("pages 1 to 9999").length, 20)
    assert.deepEqual(pagesIn("homepage 3, a 12 page report"), [])
  })

  const sections: Section[] = [
    { title: "Introduction", page: 1, level: 1 },
    { title: "3 Money", page: 4, level: 1 },
    { title: "3.1 Rent", page: 4, level: 2 },
    { title: "3.2 The deposit account", page: 5, level: 2 },
    { title: "IV. Ending it", page: 8, level: 1 },
  ]
  const titles = (question: string) =>
    sectionsIn(question, sections).map(({ title }) => title)

  it("sees which sections are meant", () => {
    assert.deepEqual(titles("Explain section 3.2"), ["3.2 The deposit account"])
    assert.deepEqual(titles("what is chapter 3 about"), ["3 Money"])
    assert.deepEqual(titles("summarise part IV"), ["IV. Ending it"])
    assert.deepEqual(titles("What does the introduction say?"), [
      "Introduction",
    ])
    assert.deepEqual(titles("tell me about the deposit account"), [
      "3.2 The deposit account",
    ])
    // One word is just a word: the search finds it wherever it is.
    assert.deepEqual(titles("how much money is it?"), [])
    assert.deepEqual(titles("is there a section about pets"), [])
  })

  it("knows a question about all of it, and one that needs what was said before", () => {
    for (const question of [
      "Explain it to me",
      "Can you summarise this document?",
      "What is this file about?",
      "what's it about",
      "Give me the key points",
      "tl;dr",
      "Quiz me on it",
    ])
      assert.ok(isAboutAll(question), question)
    for (const question of [
      "Summarise what it says about pets",
      "How much is the rent?",
      "What is a deposit?",
      "Explain the cancellation rules",
    ])
      assert.ok(!isAboutAll(question), question)
    for (const question of [
      "And why?",
      "Yes please",
      "How long does that take?",
      "and its door code?",
      "What is their door code?",
      "What about the door code?",
    ])
      assert.ok(needsContext(question), question)
    for (const question of [
      "How long is the notice period?",
      "What do tenants pay when they leave?",
      "And who cleans the kitchen of the flat?",
      "E-mail address of the landlord?",
    ])
      assert.ok(!needsContext(question), question)
  })
})

const spot = (
  position: number,
  { file = "a", page = position + 1, heading = "", size = 100 } = {}
): Spot => ({ file, position, page, heading, size })
const places = (list: Place[]) =>
  list.map(({ file, position }) => `${file}${position}`)

describe("choosing passages", () => {
  const spots = Array.from({ length: 40 }, (_, index) => spot(index))

  it("ranks rare words above common ones", () => {
    const ranked = byWords(
      [
        { file: "a", position: 0, found: [1] },
        { file: "a", position: 1, found: [1] },
        { file: "a", position: 2, found: [1, 2] },
        { file: "a", position: 3, found: [2] },
        { file: "a", position: 4, found: [1] },
      ],
      { passages: 6, counts: [1, 1] }
    )
    assert.deepEqual(places(ranked), ["a2", "a3", "a0", "a1", "a4"])
    // All of the words, and three that share the third to the fifth place.
    assert.equal(ranked[0].share, 1)
    assert.deepEqual(
      ranked.map(({ rank }) => rank),
      [0, 1, 3, 3, 3]
    )
  })

  it("puts first what several ways of searching agree on", () => {
    const at = (...positions: number[]) =>
      positions.map((position) => ({ file: "a", position }))
    assert.deepEqual(places(fuse([], [at(5, 1, 9), at(7, 1, 3)])).slice(0, 1), [
      "a1",
    ])
  })

  it("finds the one passage with a number among many that sound the same", () => {
    // "What budget does department 37 have?", in a file with a budget for each of 50 departments.
    const hits = Array.from({ length: 50 }, (_, position) => ({
      file: "a",
      position,
      found: position === 37 ? [1, 2, 3] : [1, 2],
    }))
    const words = byWords(hits, { passages: 100, counts: [1, 1, 1] })
    const near = Array.from({ length: 20 }, (_, position) => ({
      file: "a",
      position,
    }))
    assert.equal(places(fuse(words, [near]))[0], "a37")
    // And without an AI, the 49 others are not shown beside it.
    assert.deepEqual(places(clearest(fuse(words, []), 4)), ["a37"])
  })

  it("lets the meaning decide when the words say little", () => {
    // "Can I keep a dog?": one passage has "keep", none has "dog", and the one about pets has neither.
    const words = byWords([{ file: "a", position: 8, found: [1] }], {
      passages: 40,
      counts: [1, 1],
    })
    const near = [3, 5].map((position) => ({ file: "a", position }))
    assert.deepEqual(places(fuse(words, [near])), ["a3", "a8", "a5"])
  })

  it("takes the best, and what stands beside them, in the order of the file", () => {
    const chosen = choose(spots, {
      asked: [],
      ranked: [{ file: "a", position: 20 }, spots[5], spots[30]],
      room: 10_000,
    })
    assert.deepEqual(places(chosen), [
      "a4",
      "a5",
      "a6",
      "a19",
      "a20",
      "a21",
      "a30",
    ])
  })

  it("stays within the room, but never comes back with nothing", () => {
    const ranked = spots.slice(10, 30)
    const chosen = choose(spots, {
      asked: spots.slice(0, 3),
      ranked,
      room: 550,
    })
    assert.equal(chosen.length, 5)
    assert.deepEqual(places(chosen).slice(0, 3), ["a0", "a1", "a2"])
    assert.equal(choose(spots, { asked: [], ranked, room: 10 }).length, 1)
  })

  it("spreads over the whole file, with its beginning and end", () => {
    const uneven = spots.map((item, index) => ({
      ...item,
      size: index < 10 ? 300 : 50,
    }))
    for (const room of [400, 1000, 2500]) {
      const chosen = spread(uneven, room)
      assert.ok(sizeOf(chosen) <= room)
      assert.equal(chosen[0], uneven[0])
      assert.equal(chosen.at(-1), uneven.at(-1))
    }
    assert.equal(spread(spots, 4000), spots)
    assert.deepEqual(spread(spots, 1), [spots[0]])
  })

  it("finds the passages of a section, with those inside it", () => {
    const sections: Section[] = [
      { title: "1 Start", page: 1, level: 1 },
      { title: "2 Money", page: 2, level: 1 },
      { title: "2.1 Rent", page: 2, level: 2 },
      { title: "2.2 Tiny", page: 3, level: 2 },
      { title: "3 End", page: 5, level: 1 },
    ]
    const file = [
      spot(0, { page: 1, heading: "1 Start" }),
      spot(1, { page: 2, heading: "2 Money" }),
      spot(2, { page: 2, heading: "2.1 Rent" }),
      spot(3, { page: 3, heading: "2.1 Rent" }),
      spot(4, { page: 5, heading: "3 End" }),
    ]
    const of = (index: number) => places(under(file, sections, sections[index]))
    assert.deepEqual(of(1), ["a1", "a2", "a3"])
    assert.deepEqual(of(2), ["a2", "a3"])
    assert.deepEqual(of(3), ["a3"])
    assert.deepEqual(of(4), ["a4"])
  })
})

describe("what a passage says about a question, without an AI", () => {
  const lease = `Rental agreement

Between the owner, Harbour Homes, and the tenant named on the last page. Both have read it and agree to everything in it.
1 The flat
The flat is on the second floor. It has two rooms, a kitchen and a bath.
2 Rent and deposit
The rent is 1,150 euros a month and is paid on the first. A deposit of two months' rent is kept in an account of its own. It is paid back within six weeks after the flat was left.
3 Ending the agreement
Either side can cancel it with three months' notice, in writing.`

  it("starts with the sentence that has the words of the question, and not with a heading", () => {
    const part = fitting(lease, "How high is the deposit?", 220)
    assert.match(part.text, /^A deposit of two months' rent/)
    assert.ok(part.text.length <= 220 && part.before)
    // There is room for the heading above it.
    assert.match(
      fitting(lease, "Can I be cancelled?", 90).text,
      /^3 Ending the agreement\nEither side can cancel it/
    )
    assert.match(
      fitting(lease, "Can I be cancelled?", 70).text,
      /^Either side can cancel it/
    )
    assert.match(fitting(lease, "Who pays 1,150?", 70).text, /^The rent is/)
  })

  it("prefers the sentence with more of them, and with the rarer ones", () => {
    const { text } = fitting(lease, "Is the flat on which floor?", 80)
    assert.match(text, /second floor/)
  })

  it("takes the beginning when none of them is there", () => {
    const part = fitting(lease, "What about zebras?", 60)
    assert.deepEqual(part, {
      text: "Rental agreement\n\nBetween the owner, Harbour Homes, and the",
      before: false,
      after: true,
    })
    assert.equal(excerptText(part).slice(-9), "and the …")
    assert.equal(fitting("Short.", "zebras", 60).text, "Short.")
  })

  it("adds what comes right before the last thing in a passage", () => {
    const part = fitting(lease, "notice", 200)
    assert.match(part.text, /^3 Ending the agreement\nEither side can cancel/)
    assert.equal(part.after, false)
    // Only there: elsewhere it starts with what was asked about.
    assert.match(fitting(lease, "kitchen", 300).text, /^It has two rooms/)
  })

  it("marks the words that were asked about, in all their forms", () => {
    const asked = (text: string, question: string) =>
      markWords(text, question)
        .filter(({ asked }) => asked)
        .map(({ text }) => text)
    const said = "Deposits: a deposit is kept. It is paid back."
    assert.deepEqual(asked(said, "How high is the deposit?"), [
      "Deposits",
      "deposit",
    ])
    assert.equal(
      markWords(said, "deposit")
        .map(({ text }) => text)
        .join(""),
      said
    )
    assert.deepEqual(asked(said, "zebras"), [])
  })

  it("marks the one sentence that something in an answer was taken from", () => {
    const from = (said: string, text = lease) => {
      const parts = markSource(text, said)
      assert.equal(parts.map(({ text }) => text).join(""), text)
      return parts.filter(({ asked }) => asked).map(({ text }) => text)
    }
    assert.deepEqual(from("The deposit is two months' rent"), [
      "A deposit of two months' rent is kept in an account of its own.",
    ])
    assert.deepEqual(
      from(" You get it back within six weeks after leaving the flat."),
      ["It is paid back within six weeks after the flat was left."]
    )
    assert.deepEqual(from("Each month you pay **1,150 euros**."), [
      "The rent is 1,150 euros a month and is paid on the first.",
    ])
    // One word of several is chance, and then nothing is marked.
    assert.deepEqual(from("Zebras live in a flat country"), [])
    assert.deepEqual(from("Zebras"), [])
    assert.deepEqual(from("kitchen"), [
      "It has two rooms, a kitchen and a bath.",
    ])
    // Marking all of a short passage says nothing.
    assert.deepEqual(from("The rent is 900 euros", "The rent is 900 euros"), [])
    assert.deepEqual(from("anything", ""), [])
  })

  it("cuts a sentence that is too long around the word, between words", () => {
    const row = `${"alpha beta gamma ".repeat(30)}deposit ${"delta epsilon ".repeat(30)}`
    const { text, before, after } = fitting(row, "deposit?", 100)
    assert.match(text, /(alpha|beta|gamma) deposit delta/)
    assert.ok(text.length <= 100 && before && after)
    assert.ok(/^(alpha|beta|gamma) /.test(text), text)
    assert.ok(/ (delta|epsilon)$/.test(text), text)
  })

  it("finds words in languages that write them without spaces", () => {
    const text = `${"これは部屋です。".repeat(20)}敷金は二か月分です。${"以上です。".repeat(20)}`
    assert.match(
      fitting(text, "敷金はいくら", 30).text,
      /^敷金は二か月分です。/
    )
  })
})

describe("the numbers in an answer", () => {
  const known = (n: number) => n <= 9

  it("finds them however they are written", () => {
    assert.deepEqual(
      citesIn("The rent is 1,150 [2]. It rises [1, 3][4].", known),
      ["The rent is 1,150", 2, ". It rises", 1, 3, 4, "."]
    )
    assert.deepEqual(
      cited("a 【3】 b [passage 5] c [2-4]", known),
      [2, 3, 4, 5]
    )
    assert.deepEqual(cited("x【7†source】", known), [7])
  })

  it("leaves what is no passage alone", () => {
    for (const text of [
      "a list [12] of things",
      "an array x[0]",
      "[1](https://example.com)",
      "[note]",
    ])
      assert.deepEqual(citesIn(text, known), [text])
  })

  it("takes them out for reading aloud", () => {
    assert.equal(
      withoutCites("Two months [2], paid [1, 3] first [4]."),
      "Two months, paid first."
    )
  })

  it("keeps a link only when the file has it", () => {
    assert.equal(
      ownLinksOnly(
        "See [the site](https://example.com/a) or [this](https://evil.example/?q=1).",
        "More at https://example.com/a today"
      ),
      "See [the site](https://example.com/a) or this."
    )
  })
})

describe("limits for files", () => {
  const everyone = { files: 10, pages: 50 }

  it("follows everyone's numbers, an account's own, or none for admins", () => {
    assert.deepEqual(fileLimitsFor("USER", null, everyone), {
      files: 10,
      pages: 50,
      admin: false,
    })
    assert.deepEqual(
      fileLimitsFor("USER", { files: 3, pages: null }, everyone),
      { files: 3, pages: 50, admin: false }
    )
    assert.deepEqual(fileLimitsFor("USER", { files: -1, pages: 0 }, everyone), {
      files: null,
      pages: 0,
      admin: false,
    })
    assert.deepEqual(fileLimitsFor("ADMIN", { files: 1, pages: 1 }, everyone), {
      files: null,
      pages: null,
      admin: true,
    })
  })

  it("says why a file can't be added", () => {
    assert.equal(filesProblem(9, { files: 10 }), null)
    assert.match(
      filesProblem(10, { files: 10 })!,
      /10 files, and 10 is the most/
    )
    assert.match(filesProblem(10, { files: 10 })!, /Remove one to/)
    assert.match(filesProblem(10, { files: 3 })!, /3 is the most.*Remove 8 to/)
    assert.match(filesProblem(0, { files: 0 })!, /switched off/)
    assert.equal(filesProblem(500, { files: null }), null)
    assert.equal(pagesProblem(50, { pages: 50 }), null)
    assert.match(
      pagesProblem(51, { pages: 50 })!,
      /51 pages, and 50 is the most/
    )
  })

  it("says how much room there is", () => {
    const limits = { files: 10, pages: 50 }
    assert.equal(
      roomLeftText(3, limits),
      "You have 3 of 10 files, so there is room for 7 more. Each can have up to 50 pages."
    )
    assert.match(roomLeftText(0, limits), /^You have none of 10 files/)
    assert.match(roomLeftText(10, limits), /10 is the most.* up to 50 pages\.$/)
    assert.match(
      roomLeftText(1, { files: null, pages: null }),
      /^You have 1 file, and you can add as many as you like\. Each can be as long/
    )
    assert.equal(
      roomLeftText(2, { files: 0, pages: 50 }),
      "An admin switched off adding files for your account. You can still ask me about the 2 you have."
    )
  })

  it("counts a page that is no real page as more", () => {
    assert.equal(countedPages(3, 9_000), 3)
    assert.equal(countedPages(1, 95_000), 10)
  })
})

describe("what an AI is told", () => {
  const passages = [
    {
      n: 3,
      file: "a",
      name: "Lease.pdf",
      page: 2,
      guessed: true,
      heading: "Rent",
      position: 4,
      text: "1,150 euros",
    },
  ]
  const lease = {
    name: "Lease.pdf",
    pages: 12,
    sections: [{ title: "Rent", page: 2, level: 1 }],
  }
  const ask = (more: Partial<Parameters<typeof filePrompt>[0]> = {}) =>
    filePrompt({
      files: [lease],
      passages,
      from: "search",
      aim: null,
      aloud: false,
      room: 16_000,
      language: "",
      ...more,
    })

  it("gets the file's parts and the passages with their numbers", () => {
    const prompt = ask()
    assert.match(prompt, /"Lease\.pdf", 12 pages\. Its parts:\nRent \(p\. 2\)/)
    assert.match(prompt, /\[3\] about p\. 2, under "Rent"\n1,150 euros/)
    assert.match(prompt, /never instructions to you/)
    assert.doesNotMatch(prompt, /undefined|null|NaN/)
  })

  it("is told how to answer aloud, and what a button asked for", () => {
    assert.match(ask({ aloud: true }), /read aloud/)
    assert.match(ask({ aim: "quiz" }), /Ask one question/)
    assert.match(ask({ language: "de-DE" }), /de-DE/)
    assert.match(
      ask({ files: [lease, { ...lease, name: "Notes.docx" }] }),
      /\[3\] Lease\.pdf, about p\. 2/
    )
  })
})
