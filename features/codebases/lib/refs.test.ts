import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  parseRef,
  partsWith,
  refFinder,
  refText,
  withoutRefs,
  type Ref,
} from "./refs"

const find = refFinder([
  { path: "src/auth/login.ts", lines: 80 },
  { path: "src/auth/index.ts", lines: 10 },
  { path: "src/index.ts", lines: 20 },
  { path: "index.ts", lines: 5 },
  { path: "app/(shop)/orders/[id]/page.tsx", lines: 40 },
  { path: "app/(shop)/page.tsx", lines: 30 },
  { path: "lib/db.ts", lines: 9 },
  { path: "Dockerfile", lines: 12 },
])

/** The answer with its places as "<path:line>". */
const seen = (source: string) => {
  const { text, refs } = find(source)
  return partsWith(text, refs)
    .map((part) => (typeof part === "string" ? part : `<${refText(part)}>`))
    .join("")
}

describe("places in an answer", () => {
  it("finds them the way they were asked for", () => {
    assert.equal(
      seen(
        "It checks the password [src/auth/login.ts:12] and starts a session [src/auth/login.ts:20-31]."
      ),
      "It checks the password <src/auth/login.ts:12> and starts a session <src/auth/login.ts:20-31>."
    )
  })

  it("finds them in all the other ways AIs write them", () => {
    for (const [said, meant] of [
      ["See `src/auth/login.ts:12`.", "See <src/auth/login.ts:12>."],
      ["See [`src/auth/login.ts:12`].", "See <src/auth/login.ts:12>."],
      ["See (src/auth/login.ts:12).", "See <src/auth/login.ts:12>."],
      ["See 【src/auth/login.ts:12】.", "See <src/auth/login.ts:12>."],
      ["See src/auth/login.ts:L12-L14.", "See <src/auth/login.ts:12-14>."],
      ["See [login.ts:12].", "See <src/auth/login.ts:12>."],
      ["See [./src/auth/login.ts:12].", "See <src/auth/login.ts:12>."],
      [
        "See [login.ts:12](src/auth/login.ts#L12).",
        "See <src/auth/login.ts:12>.",
      ],
      ["See [src/auth/login.ts, line 12].", "See <src/auth/login.ts:12>."],
      [
        "See [src/auth/login.ts, lines 12-14].",
        "See <src/auth/login.ts:12-14>.",
      ],
      [
        "See [src/auth/login.ts:12, 20-22].",
        "See <src/auth/login.ts:12><src/auth/login.ts:20-22>.",
      ],
      [
        "See [src/auth/login.ts:12, lib/db.ts:3].",
        "See <src/auth/login.ts:12><lib/db.ts:3>.",
      ],
      [
        "See [src/auth/login.ts:12; lib/db.ts:3] and more.",
        "See <src/auth/login.ts:12><lib/db.ts:3> and more.",
      ],
      ["In src/auth/login.ts it starts.", "In <src/auth/login.ts> it starts."],
      ["[Dockerfile:3] and a Dockerfile", "<Dockerfile:3> and a Dockerfile"],
    ])
      assert.equal(seen(said), meant, said)
  })

  it("reads paths that have brackets in them", () => {
    assert.equal(
      seen("The page [app/(shop)/orders/[id]/page.tsx:12-20] loads it."),
      "The page <app/(shop)/orders/[id]/page.tsx:12-20> loads it."
    )
    assert.equal(
      seen("[orders/[id]/page.tsx:3]"),
      "<app/(shop)/orders/[id]/page.tsx:3>"
    )
  })

  it("doesn't open a file that isn't meant", () => {
    // Two are called like this, so nobody can tell which.
    assert.equal(seen("See page.tsx:3."), "See page.tsx:3.")
    // The one at the top is.
    assert.equal(seen("See index.ts:3."), "See <index.ts:3>.")
    assert.equal(seen("See auth/index.ts:3."), "See <src/auth/index.ts:3>.")
    // Another folder has one that isn't here.
    assert.equal(seen("See other/login.ts:3."), "See other/login.ts:3.")
    assert.equal(seen("See mylogin.ts:3."), "See mylogin.ts:3.")
    assert.equal(seen("Uses Node.js and Next.js."), "Uses Node.js and Next.js.")
  })

  it("keeps the file when the line was made up", () => {
    assert.equal(seen("[lib/db.ts:400]"), "<lib/db.ts>")
    assert.equal(seen("[lib/db.ts:7-400]"), "<lib/db.ts:7-9>")
  })

  it("leaves code alone", () => {
    const code = '```ts\nimport { db } from "lib/db.ts"\n```'
    assert.equal(
      seen(`Look:\n\n${code}\n\nin lib/db.ts:2`),
      `Look:\n\n${code}\n\nin <lib/db.ts:2>`
    )
    assert.equal(
      seen('Write `import "./lib/db.ts"` there'),
      'Write `import "./lib/db.ts"` there'
    )
    // Also while it is still being written.
    assert.equal(seen("```ts\nopen lib/db.ts:2"), "```ts\nopen lib/db.ts:2")
  })

  it("keeps other brackets", () => {
    assert.equal(
      seen("A list [1, 2] and [a link](https://example.com)."),
      "A list [1, 2] and [a link](https://example.com)."
    )
    assert.equal(
      seen("A row (see lib/db.ts:3) here."),
      "A row (see <lib/db.ts:3>) here."
    )
  })

  it("isn't read aloud", () => {
    assert.equal(
      withoutRefs(
        "It opens the database [lib/db.ts:3]. Then it waits [lib/db.ts:4-6].",
        find
      ),
      "It opens the database. Then it waits."
    )
  })

  it("is quick with many files and a long answer", () => {
    const many = refFinder(
      Array.from({ length: 20_000 }, (_, i) => ({
        path: `app/a${i % 300}/b${i}/page.tsx`,
        lines: 9,
      }))
    )
    const answer = Array.from(
      { length: 60 },
      (_, i) => `Text about it [app/a${i}/b${i}/page.tsx:3] and more.`
    ).join("\n")
    const start = performance.now()
    const { refs } = many(answer)
    assert.equal(refs.length, 60)
    assert.ok(performance.now() - start < 1500)
  })

  it("gives refs a page can draw", () => {
    const { text, refs } = find("[lib/db.ts:3-4]")
    assert.deepEqual(partsWith(text, refs), [
      { path: "lib/db.ts", line: 3, end: 4 } satisfies Ref,
    ])
  })
})

it("a place survives being written down", () => {
  for (const place of [
    { path: "src/a.ts" },
    { path: "src/a.ts", line: 3 },
    { path: "app/(auth)/[id]/page.tsx", line: 3, end: 40 },
  ])
    assert.deepEqual(parseRef(refText(place)), place)
  assert.equal(parseRef(""), null)
})
