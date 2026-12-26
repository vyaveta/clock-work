import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import {
  withPostgres,
  type Database,
} from "@/features/databases/server/postgres"
import { startTestPostgres } from "@/features/databases/server/test-postgres"
import type { Graph } from "../lib/graph"
import { turnsOf } from "../lib/turns"
import type { TalkMessage } from "../types"
import { keepFiles, makeGraph } from "./files"
import * as library from "./library"
import { look, placesText } from "./look"

const postgres = await startTestPostgres()

const FILES: Record<string, string> = {
  "README.md": "# Shop\n\nSells shoes to people who like shoes.",
  "src/auth/login.ts": `import { db } from "../db"
/** Lets someone in when the password is right. */
export async function signIn(email: string, password: string) {
  const user = await db.query("select * from users where email = $1", [email])
  if (!user) throw new Error("Unknown")
  return startSession(user)
}
/** Remembers who someone is for a week. */
export function startSession(user: unknown) {
  return { user, until: Date.now() + 7 * 86_400_000 }
}
`,
  "src/auth/login.test.ts":
    'import { signIn } from "./login"\ntest("login", () => signIn("a", "b"))',
  "src/cart.ts": `/** Puts something in the cart. */
export function addToCart(item: string) {
  return [item]
}
export function total(prices: number[]) {
  return prices.reduce((a, b) => a + b, 0)
}
`,
  "src/db.ts": 'import { Pool } from "pg"\nexport const db = new Pool()\n',
}

describe(
  "finding the code a question is about",
  { skip: postgres ? false : "No test database here" },
  () => {
    let graph: Graph
    const inside = <T>(work: (database: Database) => Promise<T>) =>
      withPostgres(
        postgres!.url,
        (database) => library.withTables(database, work),
        postgres!.options
      )
    const find = async (
      question: string,
      more: { before?: string; near?: string[] } = {}
    ) => {
      const found = await inside((database) =>
        look(database, "shop", graph, { question, ...more })
      )
      const best = [...found.scored].sort((a, b) => b.score - a.score)
      return { ...found, best: best.map(({ piece }) => piece) }
    }

    before(async () => {
      await inside((database) =>
        library.insert(database, "ada", { id: "shop", name: "Shop" })
      )
      await inside((database) =>
        keepFiles(
          database,
          "shop",
          Object.entries(FILES).map(([path, text]) => ({ path, text }))
        )
      )
      graph = await makeGraph(inside, "shop")
    })
    after(() => postgres!.stop())

    it("finds it by other words for the same thing", async () => {
      const { best, isWeak } = await find("Where is login handled?")
      assert.equal(best[0].path, "src/auth/login.ts")
      assert.ok(best[0].name.includes("signIn"))
      assert.equal(isWeak, false)
    })

    it("finds what something is called", async () => {
      assert.equal(
        (await find("What does addToCart do?")).best[0].path,
        "src/cart.ts"
      )
    })

    it("opens a file that is named", async () => {
      assert.equal(
        (await find("Explain src/db.ts to me")).best[0].path,
        "src/db.ts"
      )
      assert.equal((await find("what is in db.ts?")).best[0].path, "src/db.ts")
    })

    it("knows what this is, when something is open", async () => {
      assert.equal(
        (await find("What does this do?", { near: ["src/cart.ts"] })).best[0]
          .path,
        "src/cart.ts"
      )
    })

    it("knows what was talked about before", async () => {
      assert.equal(
        (await find("And why?", { before: "How does the cart work?" })).best[0]
          .path,
        "src/cart.ts"
      )
    })

    it("starts with the readme for a question about all of it", async () => {
      const { files, isWeak } = await find("What does this project do?")
      assert.equal(files[0].path, "README.md")
      assert.ok(files.length > 2)
      assert.equal(isWeak, false)
    })

    it("notices when nothing fits, so that other words can be tried", async () => {
      assert.equal((await find("Wie melden sich Leute an?")).isWeak, true)
      assert.equal(
        (await find("Wie melden sich Leute an? login session")).best[0].path,
        "src/auth/login.ts"
      )
    })

    it("shows the places when there is no AI", async () => {
      const found = await find("How long does a session last?")
      const text = placesText(found)
      assert.match(
        text,
        /^- \*\*.*startSession.*\*\* \[src\/auth\/login\.ts:\d+-\d+\]/m
      )
    })
  }
)

describe("what an AI remembers of the talk", () => {
  const said = (who: "you" | "pika", content: string): TalkMessage => ({
    id: 1,
    who,
    content,
    by: null,
  })

  it("starts with the person, and takes turns", () => {
    assert.deepEqual(
      turnsOf(
        [
          said("pika", "Hello"),
          said("you", "A"),
          said("pika", "B"),
          said("you", "C"),
        ],
        1000
      ).map(({ role }) => role),
      ["user", "assistant", "user"]
    )
    assert.deepEqual(
      turnsOf([said("you", "A"), said("pika", "b".repeat(5000))], 100),
      []
    )
    assert.deepEqual(turnsOf([], 100), [])
  })
})
