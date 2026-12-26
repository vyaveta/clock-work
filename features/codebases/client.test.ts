import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { createExplaining, type ExplainingEnv } from "./client/explaining"
import {
  draftFrom,
  fromInput,
  gather,
  together,
  type Entry,
} from "./client/gather"
import { messagesOf, talkFrom } from "./client/said"
import { batchesOf, createUploads, cut, type UploadEnv } from "./client/uploads"
import type { Codebase, ExplainLine, Note, SentFile } from "./types"

const tick = () => new Promise<void>((resolve) => setImmediate(resolve))
const quiet = async () => {
  for (let count = 0; count < 20; count++) await tick()
}

type Tree = { [name: string]: string | Uint8Array | Tree }

/** Folders and files with stand-ins for a disk. `opened`: everything that was read. */
function disk(tree: Tree, opened: string[] = [], base = ""): Entry[] {
  return Object.entries(tree).map(([name, inside]): Entry => {
    const path = base + name
    if (typeof inside === "string" || inside instanceof Uint8Array)
      return {
        kind: "file",
        name,
        open: async () => {
          opened.push(path)
          return new Blob([inside as BlobPart])
        },
      }
    return {
      kind: "folder",
      name,
      list: async () => {
        opened.push(`${path}/`)
        return disk(inside, opened, `${path}/`)
      },
    }
  })
}

const code = "export const a = 1\n"

describe("reading what was chosen", () => {
  it("reads a folder, and never opens what isn't its own or may hold passwords", async () => {
    const opened: string[] = []
    const draft = await gather(
      disk(
        {
          shop: {
            "README.md": "# Shop\n",
            ".env": "KEY=secret",
            ".env.example": "KEY=\n",
            ".gitignore": "*.local.ts\n/private\n",
            "logo.png": "x",
            "old.zip": "PK",
            node_modules: { react: { "index.js": code } },
            private: { "notes.ts": code },
            src: {
              "app.ts": code,
              "me.local.ts": code,
              deep: {
                ".gitignore": "tmp/",
                tmp: { "a.ts": code },
                "b.ts": code,
              },
            },
          },
        },
        opened
      )
    )
    assert.equal(draft.name, "shop")
    assert.deepEqual(draft.whole, [""])
    assert.deepEqual(
      draft.files.map(({ path }) => path),
      [
        ".env.example",
        ".gitignore",
        "README.md",
        "src/app.ts",
        "src/deep/.gitignore",
        "src/deep/b.ts",
      ]
    )
    assert.deepEqual(
      draft.left.map(({ path, reason }) => `${path} ${reason}`),
      [
        ".env secret",
        "logo.png binary",
        "node_modules/ junk",
        "old.zip packed",
        "private/ ignored",
        "src/deep/tmp/ ignored",
        "src/me.local.ts ignored",
      ]
    )
    for (const path of ["shop/.env", "shop/node_modules/", "shop/old.zip"])
      assert.ok(!opened.includes(path), path)
  })

  it("keeps several folders apart, and files without one", async () => {
    const draft = await gather(
      disk({
        web: { "a.ts": code },
        api: { "a.py": "x = 1" },
        "README.md": "# A",
      })
    )
    assert.deepEqual(
      draft.files.map(({ path }) => path),
      ["README.md", "api/a.py", "web/a.ts"]
    )
    assert.deepEqual(draft.whole, ["web/", "api/"])
    assert.equal(draft.folder, null)
  })

  it("reads what an <input> gives for a folder", async () => {
    const file = (path: string) =>
      Object.assign(new File([code], path.split("/").at(-1)!), {
        webkitRelativePath: path,
      })
    const draft = await gather(
      fromInput([
        file("shop/src/a.ts"),
        file("shop/node_modules/x/index.js"),
        file("shop/b.ts"),
      ])
    )
    assert.equal(draft.name, "shop")
    assert.deepEqual(
      draft.files.map(({ path }) => path),
      ["b.ts", "src/a.ts"]
    )
    assert.deepEqual(draft.left, [{ path: "node_modules/", reason: "junk" }])
  })

  it("tells text from everything else by what is in it", async () => {
    const wide = new Uint8Array([0xff, 0xfe, 0x61, 0, 0x3d, 0, 0x31, 0])
    const old = new Uint8Array([0x23, 0x20, 0x63, 0x61, 0x66, 0xe9])
    // Put together here, so that no scanner takes it for a real one.
    const key = "sk_live_" + "a1B2c3D4e5F6g7H8i9J0k1L2"
    const draft = await gather(
      disk({
        "wide.ts": wide,
        "old.py": old,
        "zip.ts": new Uint8Array([0x50, 0x4b, 3, 4, 1]),
        "tool.ts": new Uint8Array([1, 0, 2]),
        "empty.ts": " \n",
        "keys.ts": `const key = "${key}"\n`,
        "data.csv": "a,b,c\n".repeat(100_000),
      })
    )
    const texts = Object.fromEntries(
      draft.files.map(({ path, text }) => [path, text])
    )
    assert.equal(texts["wide.ts"], "a=1")
    assert.equal(texts["old.py"], "# café")
    assert.ok(!texts["keys.ts"].includes("sk_live"))
    assert.equal(draft.hidden, 1)
    assert.ok(texts["data.csv"].length <= 100_000)
    assert.deepEqual(
      draft.left.map(({ path, reason }) => `${path} ${reason}`),
      ["empty.ts empty", "tool.ts binary", "zip.ts packed"]
    )
  })

  it("goes on when something can't be read", async () => {
    const [good] = disk({ "a.ts": code })
    const bad: Entry = {
      kind: "file",
      name: "b.ts",
      open: () => Promise.reject(new Error("no")),
    }
    const locked: Entry = {
      kind: "folder",
      name: "locked",
      list: () => Promise.reject(new Error("no")),
    }
    const draft = await gather([
      { kind: "folder", name: "x", list: async () => [good, bad, locked] },
    ])
    assert.equal(draft.files.length, 1)
    assert.deepEqual(draft.left, [
      { path: "b.ts", reason: "unreadable" },
      { path: "locked/", reason: "unreadable" },
    ])
  })

  it("stops when it is told to", async () => {
    const stop = new AbortController()
    stop.abort()
    await assert.rejects(
      gather(disk({ a: { "a.ts": code } }), { signal: stop.signal })
    )
  })

  it("takes files with the same name from different folders", async () => {
    const [a] = disk({ "index.ts": code })
    const [b] = disk({ "index.ts": "export const b = 2\n" })
    const draft = await gather([a, b])
    assert.deepEqual(
      draft.files.map(({ path }) => path),
      ["index-2.ts", "index.ts"]
    )
  })

  it("adds more to what is there", async () => {
    const first = await gather(disk({ "a.ts": code, "b.ts": code }))
    const more = await gather(disk({ "b.ts": "export const b = 2\n" }))
    const both = together(first, more)
    assert.equal(both.files.length, 2)
    assert.match(both.files[1].text, /b = 2/)
  })

  it("takes a text that was pasted", () => {
    const draft = draftFrom([
      { path: "src/a.ts", text: code },
      { path: ".env", text: "A=1" },
      { path: "../b.ts", text: code },
    ])
    assert.deepEqual(
      draft.files.map(({ path }) => path),
      ["src/a.ts"]
    )
    assert.deepEqual(
      draft.left.map(({ reason }) => reason),
      ["secret", "unreadable"]
    )
  })
})

const ready = (path: string, text: string, hash = "new") => ({
  path,
  text,
  hash,
  lines: 1,
})

/** Sending with stand-ins for the server. */
function sending(patch: Partial<UploadEnv> = {}) {
  const sent: SentFile[][] = []
  const done: Codebase[] = []
  const leaving: boolean[] = []
  const finished: string[][] = []
  const env: UploadEnv = {
    hashes: async () => ({ files: [] }),
    send: async (_, files) => void sent.push(files),
    finish: async (id, gone) => {
      finished.push(gone)
      return { id, name: "Shop", graph: null, notes: [], talk: [] }
    },
    isPassing: (error) => (error as Error).message === "hiccup",
    wait: async () => {},
    onDone: (codebase) => void done.push(codebase),
    onLeaving: (isBusy) => void leaving.push(isBusy),
    ...patch,
  }
  return { uploads: createUploads(env), sent, done, leaving, finished }
}

describe("sending code", () => {
  it("cuts long texts between lines, and never inside of a character", () => {
    assert.deepEqual(cut("aaa\nbbb\nccc", 5), ["aaa\n", "bbb\n", "ccc"])
    assert.deepEqual(cut("abcdef", 4), ["abcd", "ef"])
    assert.deepEqual(cut("abc😀def", 4), ["abc", "😀de", "f"])
    const text = "x".repeat(99) + "\n"
    assert.equal(cut(text.repeat(50), 333).join(""), text.repeat(50))
  })

  it("puts small files together, and leaves long ones alone", () => {
    const files = [
      ready("a", "x".repeat(40)),
      ready("b", "x".repeat(40)),
      ready("c", "x".repeat(40)),
      ready("d", "x".repeat(200)),
    ]
    const { batches, long } = batchesOf(files, 100)
    assert.deepEqual(
      batches.map((batch) => batch.map(({ path }) => path)),
      [["a", "b"], ["c"]]
    )
    assert.deepEqual(
      long.map(({ path }) => path),
      ["d"]
    )
  })

  it("sends only what is new or changed, and says what is gone", async () => {
    const { uploads, sent, done, leaving, finished } = sending({
      hashes: async () => ({
        files: [
          { path: "a.ts", hash: "new" },
          { path: "b.ts", hash: "old" },
        ],
      }),
    })
    await uploads.start({
      id: "1",
      name: "Shop",
      files: [ready("a.ts", "a"), ready("b.ts", "b"), ready("c.ts", "c")],
      gone: ["z.ts"],
    })
    assert.deepEqual(
      sent.flat().map(({ path }) => path),
      ["b.ts", "c.ts"]
    )
    assert.deepEqual(finished, [["z.ts"]])
    assert.equal(done.length, 1)
    assert.deepEqual(leaving, [true, false])
    assert.deepEqual(uploads.all(), [])
  })

  it("tries again after a hiccup, and starts a long file anew", async () => {
    let calls = 0
    const pieces: string[] = []
    const { uploads, done } = sending({
      send: async (_, [{ path, piece }]) => {
        calls++
        if (piece) pieces.push(`${path} ${piece.at} ${piece.last}`)
        if (calls === 2) throw new Error("hiccup")
      },
    })
    const long = "x".repeat(1_500_000)
    await uploads.start({
      id: "1",
      name: "Shop",
      files: [ready("long.ts", long)],
      gone: [],
    })
    assert.deepEqual(pieces, [
      "long.ts 0 false",
      "long.ts 1 true",
      "long.ts 0 false",
      "long.ts 1 true",
    ])
    assert.equal(done.length, 1)
  })

  it("says why it stopped, and goes on from there", async () => {
    let isFull = true
    const { uploads, done } = sending({
      send: async () => {
        if (isFull) throw new Error("Your database is full.")
      },
    })
    const files = [ready("a.ts", "a")]
    await uploads.start({ id: "1", name: "Shop", files, gone: [] })
    assert.deepEqual(uploads.all(), [
      {
        id: "1",
        name: "Shop",
        phase: "failed",
        part: 0,
        problem: "Your database is full.",
      },
    ])
    isFull = false
    await uploads.again("1")
    assert.equal(done.length, 1)
    assert.deepEqual(uploads.all(), [])
  })

  it("stops without a word when it is told to", async () => {
    const { uploads, done } = sending({
      send: (_, _files, signal) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason))
        ),
    })
    const running = uploads.start({
      id: "1",
      name: "Shop",
      files: [ready("a.ts", "a")],
      gone: [],
    })
    await quiet()
    assert.equal(uploads.all()[0].phase, "sending")
    uploads.drop("1")
    await running
    assert.deepEqual([uploads.all(), done], [[], []])
  })
})

const noteOn = (target: string): Note => ({
  target,
  level: "beginner",
  madeOf: "x",
  by: "Gemini",
  body: { kind: "text", text: `About ${target}` },
})

/** Explaining with a stand-in for the server. `script`: what it says about each thing. */
function explaining(
  script: Record<string, (ExplainLine | "wait")[]> = {},
  patch: Partial<ExplainingEnv> = {}
) {
  const notes: string[] = []
  const asked: string[] = []
  const said: string[] = []
  const store = createExplaining({
    async *explain({ target }, signal) {
      asked.push(target)
      const lines = script[target] ?? [
        { kind: "start", by: "Gemini" },
        { kind: "text", text: "About" },
        { kind: "done", note: noteOn(target), saved: true },
      ]
      for (const line of lines) {
        await tick()
        signal.throwIfAborted()
        if (line === "wait")
          await new Promise((_, reject) =>
            signal.addEventListener("abort", () => reject(signal.reason))
          )
        else yield line
      }
    },
    explainAll: async () => ({
      note: noteOn("overview"),
      saved: false,
      switched: "Groq took over.",
    }),
    onNote: (_, { target }) => void notes.push(target),
    onSwitched: () => void said.push("switched"),
    onUnsaved: () => void said.push("unsaved"),
    ...patch,
  })
  return { store, notes, asked, said }
}
const ask = (target: string) =>
  ({ id: "1", target, level: "beginner" }) as const

describe("explaining", () => {
  it("shows the words as they come, and the note in the end", async () => {
    const { store, notes } = explaining()
    const texts = new Set<string | undefined>()
    store.subscribe(() => texts.add(store.writing(ask("part:a"))?.text))
    assert.equal(await store.explain(ask("part:a")), true)
    assert.deepEqual([...texts], ["", "About", undefined])
    assert.deepEqual(notes, ["part:a"])
  })

  it("starts over when another service takes over", async () => {
    const { store, said } = explaining({
      "part:a": [
        { kind: "start", by: "Gemini" },
        { kind: "text", text: "Wrong" },
        { kind: "switched", note: "Groq takes over." },
        { kind: "start", by: "Groq" },
        { kind: "text", text: "Right" },
        "wait",
      ],
    })
    const running = store.explain(ask("part:a"))
    await quiet()
    assert.deepEqual(store.writing(ask("part:a")), {
      text: "Right",
      by: "Groq",
      notes: ["Groq takes over."],
      problem: null,
    })
    assert.deepEqual(said, ["switched"])
    // The same thing isn't asked for twice.
    assert.equal(await store.explain(ask("part:a")), false)
    store.stop(ask("part:a"))
    assert.equal(await running, false)
    assert.equal(store.writing(ask("part:a")), null)
  })

  it("says why there is no explanation, and can be asked again", async () => {
    const script: Record<string, ExplainLine[]> = {
      "part:a": [{ kind: "failed", message: "Out of quota." }],
      "part:b": [{ kind: "start", by: "Gemini" }],
    }
    const { store, notes } = explaining(script)
    assert.equal(await store.explain(ask("part:a")), false)
    assert.equal(store.writing(ask("part:a"))?.problem, "Out of quota.")
    await store.explain(ask("part:b"))
    assert.match(store.writing(ask("part:b"))!.problem!, /connection was lost/)
    delete script["part:a"]
    assert.equal(await store.explain(ask("part:a")), true)
    assert.deepEqual(notes, ["part:a"])
  })

  it("explains the whole, and says so when it couldn't be kept", async () => {
    const { store, notes, said } = explaining()
    assert.equal(await store.explain(ask("overview")), true)
    assert.deepEqual([notes, said], [["overview"], ["switched", "unsaved"]])
  })

  it("explains one after another until something doesn't work", async () => {
    const { store, asked } = explaining({
      "part:c": [{ kind: "failed", message: "Out of quota." }],
    })
    await store.explainEach("1", "beginner", ["part:a", "part:b"])
    assert.equal(store.round("1"), null)
    await store.explainEach("1", "beginner", ["part:a", "part:c", "part:d"])
    assert.deepEqual(asked, ["part:a", "part:b", "part:a", "part:c"])
    assert.deepEqual(store.round("1"), {
      level: "beginner",
      done: 1,
      total: 3,
      problem: "Out of quota.",
      isRunning: false,
    })
  })

  it("finishes the box it is at when a round is stopped", async () => {
    const { store, notes, asked } = explaining()
    const running = store.explainEach("1", "beginner", ["part:a", "part:b"])
    await tick()
    store.stopRound("1")
    await running
    assert.deepEqual([notes, asked], [["part:a"], ["part:a"]])
    assert.equal(store.round("1"), null)
  })
})

describe("what was said", () => {
  it("comes back as it is in the database", () => {
    const kept = [
      { id: 7, who: "you" as const, content: "Where?", by: null },
      { id: 8, who: "pika" as const, content: "Here.", by: "Gemini" },
    ]
    const lines = messagesOf(kept)
    assert.deepEqual(lines, [
      { id: 7, who: "you", text: "Where?" },
      { id: 8, who: "pika", text: "Here.", by: "Gemini" },
    ])
    // Nothing new was said, so there is nothing to change.
    assert.equal(talkFrom(lines), null)
    assert.equal(
      talkFrom([
        ...lines,
        { id: -1, who: "pika", text: "No sound", note: true },
      ]),
      null
    )
    const after = talkFrom([
      ...lines,
      { id: -1, who: "you", text: "And why?" },
      { id: -3, who: "pika", text: "Groq is resting", note: true },
      { id: -2, who: "pika", text: "Because.", by: "Groq" },
      { id: -4, who: "you", text: "Stopped" },
      { id: -5, who: "you", text: "Still going" },
      { id: -6, who: "pika", text: "Half an ans", writing: true },
    ])
    assert.deepEqual(
      after?.map(({ id, content, by }) => [id, content, by]),
      [
        [1, "Where?", null],
        [2, "Here.", "Gemini"],
        [3, "And why?", null],
        [4, "Because.", "Groq"],
      ]
    )
  })
})
