import assert from "node:assert/strict"
import { after, describe, it } from "node:test"
import {
  withPostgres,
  type Database,
} from "@/features/databases/server/postgres"
import { startTestPostgres } from "@/features/databases/server/test-postgres"
import { hashOf } from "../lib/clean"
import { VERSION } from "../lib/graph"
import type { Note } from "../types"
import { keepFiles, makeGraph } from "./files"
import * as library from "./library"

const postgres = await startTestPostgres()

const LOGIN = `import { db } from "./db"
/** Lets someone in. */
export async function signIn(email: string) {
  return db.query("select * from users where email = $1", [email])
}
`
const DB = `import { Pool } from "pg"
export const db = new Pool()
`

describe(
  "keeping codebases in someone's own database",
  { skip: postgres ? false : "No test database here" },
  () => {
    const inside = <T>(work: (database: Database) => Promise<T>) =>
      withPostgres(
        postgres!.url,
        (database) => library.withTables(database, work),
        postgres!.options
      )
    const make = async (
      id: string,
      owner: string,
      files: Record<string, string>
    ) => {
      await inside((database) =>
        library.insert(database, owner, { id, name: `The ${id}` })
      )
      await inside((database) =>
        keepFiles(
          database,
          id,
          Object.entries(files).map(([path, text]) => ({ path, text }))
        )
      )
      return makeGraph(inside, id)
    }
    const opened = async (owner: string, id: string) =>
      (await inside((database) => library.open(database, owner, id)))!

    after(() => postgres!.stop())

    it("starts with nothing, in a database that has nothing yet", async () => {
      assert.deepEqual(
        await inside((database) => library.listAll(database, "nobody")),
        []
      )
      assert.equal(
        await inside((database) => library.count(database, "nobody")),
        0
      )
    })

    it("keeps files, makes their map and gives both back", async () => {
      const graph = await make("shop", "ada", {
        "src/login.ts": LOGIN,
        "src/db.ts": DB,
        "schema.sql": "create table users (id int primary key, email text);",
        "README.md": "# Shop\n\nSells shoes to people.",
      })
      assert.deepEqual(
        graph.files.map(({ path }) => path),
        ["README.md", "schema.sql", "src/db.ts", "src/login.ts"]
      )
      assert.deepEqual(
        graph.services.map(({ name }) => name),
        ["PostgreSQL"]
      )
      assert.deepEqual(
        graph.tables.map(({ name }) => name),
        ["users"]
      )
      const found = await opened("ada", "shop")
      assert.deepEqual(found.graph, graph)
      assert.equal(found.name, "The shop")
      const [listed] = await inside((database) =>
        library.listAll(database, "ada")
      )
      assert.deepEqual(listed.stats, {
        files: 4,
        lines: 11,
        languages: ["TypeScript", "SQL"],
        about: "Sells shoes to people.",
      })
      assert.ok(!Number.isNaN(Date.parse(listed.updatedAt)))
    })

    it("is only there for the one it belongs to", async () => {
      await inside(async (database) => {
        assert.equal(await library.open(database, "eve", "shop"), null)
        assert.equal(await library.openGraph(database, "eve", "shop"), null)
        assert.equal(
          await library.readFile(database, "eve", {
            id: "shop",
            path: "src/db.ts",
          }),
          null
        )
        assert.equal(await library.isTheirs(database, "eve", "shop"), false)
        assert.equal(
          await library.rename(database, "eve", { id: "shop", name: "Mine" }),
          false
        )
        await library.drop(database, "eve", "shop")
        assert.equal(await library.isTheirs(database, "ada", "shop"), true)
      })
    })

    it("knows a file again that hasn't changed, and never keeps a key", async () => {
      const key = "sk-" + "proj-a1B2c3D4e5F6g7H8i9J0"
      await make("keys", "ada", {
        "a.ts": `const a = "${key}"\r\nconst b = 1\r\n`,
      })
      const file = await inside((database) =>
        library.readFile(database, "ada", { id: "keys", path: "a.ts" })
      )
      assert.ok(!file!.content.includes(key))
      assert.ok(!file!.content.includes("\r"))
      const hashes = await inside((database) =>
        library.hashesOf(database, "keys")
      )
      assert.deepEqual(hashes, [{ path: "a.ts", hash: hashOf(file!.content) }])
    })

    it("leaves out what can't be read, and refuses archives", async () => {
      const graph = await make("odd", "ada", {
        "a.ts": "export const a = 1",
        ".env": "SECRET=1",
        "b.ts": "  ",
        "c.ts": "a\0b",
        "../d.ts": "export const d = 1",
        "half.ts": 'const x = "\ud800" // \u{1F600}',
      })
      assert.deepEqual(
        graph.files.map(({ path }) => path),
        ["a.ts", "half.ts"]
      )
      await assert.rejects(
        make("zip", "ada", { "a.zip": "PK" }),
        /can't take zip files/
      )
    })

    it("puts a long file together from its pieces", async () => {
      await inside((database) =>
        library.insert(database, "ada", { id: "long", name: "Long" })
      )
      const send = (text: string, at: number, last: boolean) =>
        inside((database) =>
          keepFiles(database, "long", [
            { path: "a.ts", text, piece: { at, last } },
          ])
        )
      await send("export function one() {\n  ret", 0, false)
      assert.deepEqual(
        await inside((database) => library.hashesOf(database, "long")),
        []
      )
      await send("urn two()\n}\n", 1, false)
      await send("function two() {\n  return 2\n}\n", 2, true)
      const file = await inside((database) =>
        library.readFile(database, "ada", { id: "long", path: "a.ts" })
      )
      assert.deepEqual(
        file!.facts.items.map(({ name, line }) => [name, line]),
        [
          ["one", 1],
          ["two", 4],
        ]
      )
      // One that was never finished isn't part of it.
      await inside((database) =>
        keepFiles(database, "long", [
          { path: "b.ts", text: "x", piece: { at: 0, last: false } },
        ])
      )
      await inside((database) => library.dropFiles(database, "long", []))
      assert.deepEqual(
        (await makeGraph(inside, "long")).files.map(({ path }) => path),
        ["a.ts"]
      )
    })

    it("reads files again that an older version read", async () => {
      await inside(({ query }) =>
        query(
          `UPDATE clock_work.codebase_files SET facts = '{"v": 0, "items": [], "imports": []}' WHERE codebase = 'shop' AND path = 'src/login.ts'`
        )
      )
      const graph = await makeGraph(inside, "shop")
      assert.equal(graph.version, VERSION)
      assert.deepEqual(graph.links.length, 1)
    })

    it("finds files by the words in them, and by what things are called", async () => {
      const hits = await inside((database) =>
        library.findFiles(database, "shop", [
          "signin",
          "email",
          "user",
          "nothing",
        ])
      )
      const byPath = new Map(hits.map((hit) => [hit.path, hit]))
      assert.deepEqual(byPath.get("src/login.ts")!.named, ["signin"])
      assert.deepEqual(byPath.get("src/login.ts")!.said.sort(), [
        "email",
        "signin",
        "user",
      ])
      assert.deepEqual(byPath.get("schema.sql")!.named, ["user"])
      assert.ok(!byPath.has("src/db.ts"))
      assert.deepEqual(
        await inside((database) =>
          library.findFiles(database, "shop", ["it's", "a:*", "&|!"])
        ),
        []
      )
    })

    it("keeps what an AI explained, one for each level, and drops it with its file", async () => {
      const note = (
        target: string,
        level: Note["level"],
        text: string
      ): Note => ({
        target,
        level,
        madeOf: "x",
        by: "Gemini",
        body: { kind: "text", text },
      })
      await inside(async (database) => {
        await library.saveNote(
          database,
          "shop",
          note("part:src/login.ts", "beginner", "One")
        )
        await library.saveNote(
          database,
          "shop",
          note("part:src/login.ts", "developer", "Two")
        )
        await library.saveNote(
          database,
          "shop",
          note("part:src/login.ts", "beginner", "Three \0 \ud800")
        )
        await library.saveNote(database, "shop", {
          ...note("overview", "beginner", ""),
          body: {
            kind: "overview",
            overview: { summary: "A shop.", parts: [], links: [], start: [] },
          },
        })
      })
      const { notes } = await opened("ada", "shop")
      assert.deepEqual(
        notes.map(({ target, level, body }) => [
          target,
          level,
          body.kind === "text" ? body.text : body.overview.summary,
        ]),
        [
          ["overview", "beginner", "A shop."],
          ["part:src/login.ts", "beginner", "Three  \ufffd"],
          ["part:src/login.ts", "developer", "Two"],
        ]
      )
      assert.equal(
        (await inside((database) =>
          library.readNoteOf(database, "shop", "part:src/login.ts", "developer")
        ))!.by,
        "Gemini"
      )
      await inside((database) =>
        library.dropFiles(database, "shop", ["src/login.ts"])
      )
      await makeGraph(inside, "shop")
      assert.deepEqual(
        (await opened("ada", "shop")).notes.map(({ target }) => target),
        ["overview"]
      )
    })

    it("keeps what was asked, in order, and not without end", async () => {
      for (let index = 0; index < 103; index++)
        await inside((database) =>
          library.keepTalk(database, "shop", {
            question: `q${index}`,
            answer: `a${index}`,
            by: index ? "Groq" : null,
          })
        )
      const { talk } = await opened("ada", "shop")
      assert.equal(talk.length, 200)
      assert.deepEqual(
        talk.slice(-2).map(({ who, content, by }) => [who, content, by]),
        [
          ["you", "q102", null],
          ["pika", "a102", "Groq"],
        ]
      )
      const last = await inside((database) =>
        library.readTalk(database, "shop", 3)
      )
      assert.deepEqual(
        last.map(({ content }) => content),
        ["a101", "q102", "a102"]
      )
      const [{ count }] = await inside(({ query }) =>
        query("SELECT count(*)::int AS count FROM clock_work.codebase_talk")
      )
      assert.equal(count, 200)
      await inside((database) => library.dropTalk(database, "shop"))
      assert.deepEqual((await opened("ada", "shop")).talk, [])
    })

    it("takes everything out with the codebase", async () => {
      await inside((database) => library.drop(database, "ada", "shop"))
      const left = await inside(({ query }) =>
        query<{ files: number; notes: number }>(
          `SELECT (SELECT count(*)::int FROM clock_work.codebase_files WHERE codebase = 'shop') AS files,
                  (SELECT count(*)::int FROM clock_work.codebase_notes WHERE codebase = 'shop') AS notes`
        )
      )
      assert.deepEqual(left, [{ files: 0, notes: 0 }])
      assert.equal(
        await inside((database) => library.open(database, "ada", "shop")),
        null
      )
    })

    it("keeps a large codebase in a few seconds", async () => {
      const files = Object.fromEntries(
        Array.from({ length: 1500 }, (_, i) => [
          `src/p${i % 30}/f${i}.ts`,
          `import { f${(i + 1) % 1500} } from "../p${((i + 1) % 1500) % 30}/f${(i + 1) % 1500}"\nexport const f${i} = () => f${(i + 1) % 1500}()\n`,
        ])
      )
      const graph = await make("large", "ada", files)
      assert.equal(graph.files.length, 1500)
      assert.equal(graph.links.length, 1500)
    })
  }
)
