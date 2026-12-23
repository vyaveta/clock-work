import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { ServiceError } from "@/features/pika/lib/chain"
import {
  withPostgres,
  type Database,
} from "@/features/databases/server/postgres"
import { startTestPostgres } from "@/features/databases/server/test-postgres"
import type { Passage } from "../lib/passages"
import { subjectOf, termsOf } from "../lib/question"
import { byWords } from "../lib/rank"
import { embedPassages, embedQuestion } from "./embed"
import * as library from "./library"

const passage = (
  position: number,
  content: string,
  heading = "",
  page = 1
): Passage => ({ position, page, heading, content })

const LEASE = [
  passage(0, "The flat has three rooms and a kitchen.", "The flat"),
  passage(
    1,
    "The rent is 1,150 euros a month, paid before the third day.",
    "Rent",
    2
  ),
  passage(2, "The deposit is two months of rent.", "Rent", 2),
  passage(
    3,
    "Either side can cancel the agreement in writing. After cancellation, the flat is handed back clean.",
    "3.2 Ending it",
    3
  ),
]
const NOTES = [
  passage(0, "Wind power made 41 GWh. 風力は最大の電源だった。"),
  passage(
    1,
    "Don't forget O'Brien's report; it's in \\\\share {a,b} \"quoted\"."
  ),
]

const postgres = await startTestPostgres()

describe(
  "keeping files in someone's own database",
  { skip: postgres ? false : "No test database here" },
  () => {
    const inside = <T>(work: (database: Database) => Promise<T>) =>
      withPostgres(postgres!.url, work, postgres!.options)

    before(async () => {
      // Several at once, as when two files are added together.
      await Promise.all([1, 2, 3].map(() => inside(library.prepare)))
      await inside(async (database) => {
        await library.keepPassages(database, "lease", LEASE)
        await library.keepPassages(database, "notes", NOTES)
      })
    })
    after(() => postgres!.stop())

    const found = (question: string, files = ["lease", "notes"]) =>
      inside(async (database) => {
        const hits = await library.matching(
          database,
          files,
          termsOf(subjectOf(question))
        )
        return byWords(hits, { passages: 6, counts: Array(9).fill(1) }).map(
          ({ file, position }) => `${file} ${position}`
        )
      })

    it("keeps passages as they were, and counts them", async () => {
      const [texts, count] = await inside(async (database) => [
        await library.textsOf(
          database,
          NOTES.map(({ position }) => ({ file: "notes", position }))
        ),
        await library.tally(database, "lease"),
      ])
      assert.deepEqual(
        [...texts.values()].sort(),
        NOTES.map(({ content }) => content).sort()
      )
      assert.deepEqual(count, {
        passages: 4,
        characters: LEASE.reduce((sum, item) => sum + item.content.length, 0),
        embedded: 0,
      })
    })

    it("lists where every passage is, file by file", async () => {
      const spots = await inside((database) =>
        library.spotsOf(database, ["notes", "lease"])
      )
      assert.deepEqual(
        spots.map(({ file, position }) => `${file} ${position}`),
        ["notes 0", "notes 1", "lease 0", "lease 1", "lease 2", "lease 3"]
      )
      assert.equal(spots[3].page, 2)
      assert.equal(spots[3].heading, "Rent")
      assert.equal(spots[3].size, LEASE[1].content.length)
    })

    it("finds passages by their words, in other forms too", async () => {
      assert.deepEqual(await found("Can I cancel it?"), ["lease 3"])
      assert.deepEqual(await found("what about cancelling?"), ["lease 3"])
      assert.deepEqual(await found("How many room does it have?"), ["lease 0"])
      // In a heading, and a number that is kept in two parts.
      assert.deepEqual(await found("ending"), ["lease 3"])
      assert.deepEqual(await found("Who pays 1,150?"), ["lease 1"])
      assert.deepEqual(await found("what is 3.2 about"), ["lease 3"])
      // "Deposit" is rarer than "rent", so it says more.
      assert.equal(
        (await found("Is the deposit more than the rent?"))[0],
        "lease 2"
      )
      assert.deepEqual(await found("nothing of the kind"), [])
    })

    it("finds words in languages without spaces, and only in the files asked about", async () => {
      assert.deepEqual(await found("風力の電源は？"), ["notes 0"])
      assert.deepEqual(await found("O'Brien's report"), ["notes 1"])
      assert.deepEqual(await found("wind power", ["lease"]), [])
    })

    it("takes no harm from signs that mean something to a database", async () => {
      for (const question of [
        "'; DROP TABLE clock_work.passages; --",
        "rent & | ! ( ) :* <-> \\ '",
        "''''",
        "%_*",
      ])
        await found(question)
      assert.deepEqual(await found("deposit"), ["lease 2"])
    })

    it("finds passages by what they mean", async () => {
      const at = (position: number, ...vector: number[]) => ({
        position,
        vector,
      })
      const [nearest, left] = await inside(async (database) => {
        await library.keepNumbers(database, "lease", [
          at(0, 1, 0, 0),
          at(1, 0, 1, 0),
          at(2, 0.1, 0.9, 0.123456789),
        ])
        return [
          await library.nearest(database, ["lease", "notes"], [0, 1, 0], 2),
          await library.withoutNumbers(database, "lease", 10),
        ]
      })
      assert.deepEqual(
        nearest.map(({ position }) => position),
        [1, 2]
      )
      assert.deepEqual(
        left.map(({ position }) => position),
        [3]
      )
      const count = await inside(async (database) => {
        await library.dropNumbers(database, "lease")
        return library.tally(database, "lease")
      })
      assert.equal(count.embedded, 0)
    })

    it("keeps a conversation, with the passages behind each answer", async () => {
      const source = {
        n: 1,
        file: "lease",
        name: "Lease.pdf",
        page: 2,
        guessed: false,
        heading: "Rent",
        position: 1,
      }
      const messages = await inside(async (database) => {
        await library.keepMessages(database, "lease", "How much?", {
          text: "1,150 euros [1].",
          by: "Gemini",
          sources: [source, { ...source, n: 2, file: "gone" }],
        })
        await library.keepMessages(database, "lease", "And when?", {
          text: "Before the third.",
          by: null,
          sources: [],
        })
        await library.keepMessages(database, "other", "?", {
          text: "!",
          by: null,
          sources: [],
        })
        return library.conversationOf(database, "lease", 3)
      })
      assert.deepEqual(
        messages.map(({ who, text }) => `${who}: ${text}`),
        ["pika: 1,150 euros [1].", "you: And when?", "pika: Before the third."]
      )
      assert.equal(messages[0].by, "Gemini")
      assert.equal(messages[0].sources![0].text, LEASE[1].content)
      assert.equal(messages[0].sources![1].text, null)
      assert.ok(messages[0].id < messages[1].id)
    })

    it("takes a file out with its conversation, and leaves the rest", async () => {
      const left = await inside(async (database) => {
        await library.dropFile(database, "lease")
        return {
          lease: (await library.tally(database, "lease")).passages,
          notes: (await library.tally(database, "notes")).passages,
          messages: (await library.messagesOf(database, "lease", 9)).length,
          other: (await library.messagesOf(database, "other", 9)).length,
        }
      })
      assert.deepEqual(left, { lease: 0, notes: 2, messages: 0, other: 2 })
    })
  }
)

describe("asking a service what a text is about", () => {
  const answering =
    (answer: unknown, asked: { url: string; body: unknown }[], status = 200) =>
    async (url: string | URL | Request, init?: RequestInit) => {
      asked.push({ url: String(url), body: JSON.parse(String(init?.body)) })
      return Response.json(answer, { status })
    }
  const pieces = [
    { heading: "Rent", content: "1,150 euros" },
    { heading: "", content: "Two rooms" },
  ]

  it("asks Gemini, telling it which is a passage and which a question", async () => {
    const asked: { url: string; body: unknown }[] = []
    const vectors = await embedPassages(
      "gemini",
      { value: "key" },
      "Lease.pdf",
      pieces,
      {
        fetcher: answering(
          { embeddings: [{ values: [1, 2] }, { values: [3, 4] }] },
          asked
        ),
      }
    )
    assert.deepEqual(vectors, [
      [1, 2],
      [3, 4],
    ])
    assert.match(asked[0].url, /gemini-embedding-2:batchEmbedContents$/)
    const { requests } = asked[0].body as {
      requests: { content: { parts: { text: string }[] } }[]
    }
    assert.deepEqual(
      requests.map(({ content }) => content.parts[0].text),
      [
        "title: Lease.pdf: Rent | text: 1,150 euros",
        "title: Lease.pdf | text: Two rooms",
      ]
    )
    await embedQuestion("gemini", { value: "key" }, "How much?", {
      fetcher: answering({ embeddings: [{ values: [1] }] }, asked),
    })
    assert.match(
      JSON.stringify(asked[1].body),
      /task: question answering \| query: How much\?/
    )
  })

  it("asks Cloudflare, and puts its answers in order", async () => {
    const asked: { url: string; body: unknown }[] = []
    const vectors = await embedPassages(
      "cloudflare",
      { value: "key", accountId: "abc" },
      "Lease.pdf",
      pieces,
      {
        fetcher: answering(
          {
            data: [
              { index: 1, embedding: [3] },
              { index: 0, embedding: [1] },
            ],
          },
          asked
        ),
      }
    )
    assert.deepEqual(vectors, [[1], [3]])
    assert.match(asked[0].url, /accounts\/abc\/ai\/v1\/embeddings$/)
  })

  it("says why it didn't work, and takes no half answers", async () => {
    const reason = async (work: Promise<unknown>) => {
      try {
        await work
      } catch (error) {
        assert.ok(error instanceof ServiceError, String(error))
        return error.failure.reason
      }
      return "nothing"
    }
    const gemini = (answer: unknown, status = 200) =>
      embedPassages("gemini", { value: "key" }, "Lease.pdf", pieces, {
        fetcher: answering(answer, [], status),
      })
    assert.equal(
      await reason(gemini({ embeddings: [{ values: [1] }] })),
      "refused"
    )
    assert.equal(
      await reason(
        gemini({ embeddings: [{ values: [1] }, { values: ["x"] }] })
      ),
      "refused"
    )
    assert.equal(
      await reason(
        gemini(
          {
            error: {
              status: "RESOURCE_EXHAUSTED",
              details: [{ retryDelay: "34s" }],
            },
          },
          429
        )
      ),
      "busy"
    )
    assert.equal(
      await reason(
        gemini(
          {
            error: {
              status: "RESOURCE_EXHAUSTED",
              details: [{ quotaId: "EmbedContentRequestsPerDayPerProject" }],
            },
          },
          429
        )
      ),
      "quota"
    )
    assert.equal(
      await reason(
        embedQuestion("cloudflare", { value: "key" }, "?", {
          fetcher: answering({}, []),
        })
      ),
      "setup"
    )
  })
})
