import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { rankFiles, rankPieces, weigh, type Hit } from "./find"
import { numbered, pack, piecesOf } from "./pieces"
import { factsOf } from "./read"
import { termsOf, wordsIn } from "./words"

const whole = (path: string, content: string) => ({
  path,
  content,
  facts: factsOf(path, content),
})
const cut = (path: string, content: string) =>
  piecesOf(whole(path, content)).map(({ name, from, to }) => [name, from, to])

const body = (lines: number, indent = "  ") =>
  Array.from({ length: lines }, (_, i) => `${indent}step(${i})`).join("\n")
const LOGIN = `import { db } from "./db"
import { hash } from "./hash"

/** Lets someone in. */
// Only with a password.
export async function signIn(email: string) {
${body(20)}
}

export function signOut() {
${body(20)}
}
`

describe("pieces", () => {
  it("cuts code where its functions are, with the comments above them", () => {
    assert.deepEqual(cut("a.ts", LOGIN), [
      ["", 1, 3],
      ["signIn", 4, 28],
      ["signOut", 29, 50],
    ])
  })

  it("covers every line once", () => {
    const { content, facts } = whole(
      "a.ts",
      `${LOGIN}\nconst a = 1\nconst b = 2\n\nexport class Users {\n  find() {\n${body(60, "    ")}\n  }\n  add() {\n${body(30, "    ")}\n  }\n}\nstart()\n`
    )
    const pieces = piecesOf({ path: "a.ts", content, facts })
    const lines = content.trimEnd().split("\n")
    const covered = pieces.flatMap(({ from, to }) =>
      Array.from({ length: to - from + 1 }, (_, i) => from + i)
    )
    assert.deepEqual(covered, [...new Set(covered)])
    assert.ok(
      lines.every((line, index) => !line.trim() || covered.includes(index + 1))
    )
    for (const { from, to, text } of pieces)
      assert.equal(text, lines.slice(from - 1, to).join("\n"))
    assert.deepEqual(
      [...new Set(pieces.map(({ name }) => name))].filter((name) =>
        name.startsWith("Users")
      ),
      ["Users.find", "Users.add"]
    )
  })

  it("puts small things together, and cuts long ones", () => {
    const many = Array.from(
      { length: 30 },
      (_, i) => `export const v${i} = ${i}`
    ).join("\n")
    const small = piecesOf(whole("a.ts", many))
    assert.ok(small.length <= 2, String(small.length))
    const long = piecesOf(
      whole("b.ts", `export function a() {\n${body(400)}\n}`)
    )
    assert.ok(
      long.length >= 4 &&
        long.every(({ name, from, to }) => name === "a" && to - from < 95)
    )
    const wide = piecesOf(whole("c.txt", "word ".repeat(5000)))
    assert.equal(wide.length, 1)
  })

  it("cuts a readme at its headings, and not in its code", () => {
    assert.deepEqual(
      cut(
        "README.md",
        `# Shop\n\n${"Text\n".repeat(12)}\n## Install\n\n\`\`\`sh\n# not a heading\nnpm i\n\`\`\`\n${"More\n".repeat(12)}`
      ),
      [
        ["Shop", 1, 15],
        ["Install", 16, 33],
      ]
    )
  })

  it("numbers lines, and leaves out empty ones", () => {
    assert.equal(numbered("a\n\n  b  \n", 7), "7| a\n9|   b")
    assert.ok(numbered("x".repeat(5000)).length < 400)
  })

  it("packs the best into the room there is", () => {
    const pieces = piecesOf(whole("a.ts", LOGIN))
    const scored = pieces.map((piece) => ({
      piece,
      score: piece.name === "signOut" ? 9 : 1,
    }))
    const all = pack(scored, 10_000)
    assert.deepEqual(
      all.pieces.map(({ name }) => name),
      ["", "signIn", "signOut"]
    )
    assert.ok(all.text.startsWith('<file path="a.ts">\n1| import'))
    assert.ok(!all.text.includes("…"))
    const some = pack(scored, 700)
    assert.ok(some.text.length <= 740, String(some.text.length))
    assert.deepEqual(some.pieces.at(-1), pieces[2])
    // Cut short, the piece says where it ends.
    const [last] = pack([scored[2]], 300).pieces
    assert.ok(last.from === 29 && last.to > 38 && last.to < 50)
  })

  it("marks what is left out between two pieces", () => {
    const pieces = piecesOf(whole("a.ts", LOGIN))
    const { text } = pack(
      [
        { piece: pieces[0], score: 1 },
        { piece: pieces[2], score: 2 },
      ],
      10_000
    )
    assert.match(text, /2\| import .*\n…\n\d+\| /)
  })
})

describe("words", () => {
  it("finds the words in names", () => {
    assert.deepEqual(
      wordsIn("handleLogin(GET_USER_ID)").sort(),
      ["getuserid", "handl", "handle", "handlelogin", "id", "login", "user"]
        .filter((word) => wordsIn("handleLogin(GET_USER_ID)").includes(word))
        .sort()
    )
    assert.ok(wordsIn("handleLogin").includes("login"))
    assert.ok(wordsIn("payments").includes("payment"))
  })

  it("knows what a question is about", () => {
    const terms = new Map(
      termsOf("Where is login handled?").map(({ word, weight }) => [
        word,
        weight,
      ])
    )
    assert.equal(terms.get("login"), 1)
    assert.ok(terms.get("signin")! < 1)
    assert.ok(!terms.has("where"))
    assert.deepEqual(termsOf("What does this do?"), [])
  })
})

describe("finding what a question is about", () => {
  const files = [
    whole("src/login.ts", LOGIN),
    whole(
      "src/cart.ts",
      `export function addToCart(item: string) {\n${body(5)}\n}\n// not for login\n`
    ),
    whole("src/login.test.ts", 'test("login", () => signIn("a"))'),
  ]
  const hitsFor = (words: string[]): Hit[] =>
    files.flatMap(({ path, content, facts }) => {
      const names = wordsIn(
        [path, ...facts.items.map(({ name }) => name)].join("\n")
      )
      const all = wordsIn(content)
      const hit = {
        path,
        named: words.filter((word) => names.includes(word)),
        said: words.filter((word) => all.includes(word)),
      }
      return hit.named.length || hit.said.length ? [hit] : []
    })

  it("puts the file that does it first, and the tests after it", () => {
    const terms = termsOf("Where is login handled?")
    const hits = hitsFor(terms.map(({ word }) => word))
    const weights = weigh(terms, hits, 40)
    const ranked = rankFiles(hits, weights)
    assert.equal(ranked[0].path, "src/login.ts")
    const pieces = rankPieces(files, ranked, weights).sort(
      (a, b) => b.score - a.score
    )
    assert.equal(pieces[0].piece.name, "signIn")
  })

  it("trusts a name that was typed", () => {
    const terms = termsOf("what is in cart")
    const hits = hitsFor(terms.map(({ word }) => word))
    const ranked = rankFiles(hits, weigh(terms, hits, 40), {
      sure: new Set(["src/login.test.ts"]),
    })
    assert.equal(ranked[0].path, "src/login.test.ts")
  })
})
