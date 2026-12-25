import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import {
  withPostgres,
  type Database,
} from "@/features/databases/server/postgres"
import { startTestPostgres } from "@/features/databases/server/test-postgres"
import { newQuest, tick } from "../lib/quest"
import type { Quest, QuestDraft } from "../types"
import * as library from "./library"

const TODAY = "2026-12-24"

const draft = (title: string, steps: string[], more = {}): QuestDraft => ({
  title,
  why: "",
  area: "study",
  effort: "medium",
  kind: "goal",
  steps: steps.map((step) => ({
    title: step,
    due: TODAY,
    time: null,
    minutes: null,
  })),
  routine: null,
  due: null,
  remind: true,
  link: null,
  ...more,
})

let ids = 0
const make = (title: string, steps: string[], more = {}): Quest =>
  newQuest(draft(title, steps, more), {
    id: `q${++ids}`,
    today: TODAY,
    now: "2026-12-24T10:00:00.000Z",
    newId: () => `s${++ids}`,
  })

const postgres = await startTestPostgres()

describe(
  "keeping quests in someone's own database",
  { skip: postgres ? false : "No test database here" },
  () => {
    const inside = <T>(work: (database: Database) => Promise<T>) =>
      withPostgres(
        postgres!.url,
        (database) => library.withTables(database, work),
        postgres!.options
      )
    const board = (owner: string) =>
      inside((database) => library.readBoard(database, owner, TODAY))

    before(async () => {
      // The first visit, in a database that has nothing yet.
      const empty = await board("nobody")
      assert.deepEqual(empty, {
        quests: [],
        days: [],
        totals: { xp: 0, deeds: 0, quests: 0, areas: {} },
        recent: [],
        about: "",
      })
      // Several pages that make the tables at once.
      await Promise.all([1, 2, 3].map(() => inside(library.prepare)))
    })
    after(() => postgres!.stop())

    it("keeps quests as they are and in their order, apart for each account", async () => {
      const quests = [
        make("Exam 'final'; DROP TABLE x;--", ["Read \\ {it}", "Learn „it“"]),
        make("Second", ["Only"]),
        make("Apply", [], {
          kind: "routine",
          routine: { days: [1, 2], time: "09:00", minutes: 30, until: null },
          link: { to: "learning", subject: "C++" },
        }),
      ]
      assert.equal(
        await inside((database) =>
          library.insertQuests(database, "ann", quests)
        ),
        true
      )
      await inside((database) =>
        library.insertQuests(database, "bob", [make("Bob's", ["Mine"])])
      )
      assert.deepEqual((await board("ann")).quests, quests)
      assert.deepEqual(
        (await board("bob")).quests.map(({ title }) => title),
        ["Bob's"]
      )
      const [first] = quests
      assert.equal(
        await inside((database) =>
          library.findQuest(database, "bob", first.id)
        ),
        null
      )
      assert.equal(
        await inside((database) =>
          library.dropQuest(database, "bob", first.id)
        ),
        null
      )
    })

    it("adds up what was done, once, and takes it back", async () => {
      const quest = make("Two steps", ["One", "Two"])
      await inside((database) => library.insertQuests(database, "cat", [quest]))
      const [one, two] = quest.steps
      const save = (
        from: Quest,
        version: number,
        item: string,
        done: boolean
      ) =>
        inside(async (database) => {
          const outcome = tick(from, item, done, TODAY)!
          const saved = await library.saveQuest(
            database,
            "cat",
            outcome.quest,
            version,
            outcome
          )
          return { ...outcome, saved }
        })
      const first = await save(quest, 1, one.id, true)
      assert.equal(first.saved, true)
      // Another tab had the version before it: nothing of its change is kept.
      assert.equal((await save(quest, 1, two.id, true)).saved, false)
      const second = await save(first.quest, 2, two.id, true)
      assert.equal(second.saved, true)

      let now = await board("cat")
      assert.equal(now.quests[0].status, "done")
      assert.deepEqual(now.totals, {
        xp: 60,
        deeds: 2,
        quests: 1,
        areas: { study: 2 },
      })
      assert.deepEqual(now.days, [{ day: TODAY, xp: 60, deeds: 2 }])
      assert.deepEqual(
        now.recent.map(({ item, xp }) => [item, xp]),
        [
          ["quest", 20],
          [two.id, 20],
          [one.id, 20],
        ]
      )

      await save(second.quest, 3, two.id, false)
      now = await board("cat")
      assert.deepEqual(now.totals, {
        xp: 20,
        deeds: 1,
        quests: 0,
        areas: { study: 1 },
      })

      // What was earned stays when the quest goes.
      await inside((database) => library.dropQuest(database, "cat", quest.id))
      now = await board("cat")
      assert.equal(now.quests.length, 0)
      assert.equal(now.totals.xp, 20)
    })

    it("doesn't take more quests than there can be", async () => {
      const many = Array.from({ length: 299 }, (_, index) =>
        make(`Quest ${index}`, ["Do"])
      )
      const add = (quests: Quest[]) =>
        inside((database) => library.insertQuests(database, "dan", quests))
      assert.equal(await add(many), true)
      assert.equal(await add([make("300", ["Do"]), make("301", ["Do"])]), false)
      assert.equal(await add([make("300", ["Do"])]), true)
      assert.equal(await add([make("301", ["Do"])]), false)
      assert.equal(
        await inside((database) => library.countQuests(database, "dan")),
        300
      )
    })

    it("leaves out what isn't a quest any more, and repairs small things", async () => {
      const quest = make("Whole", ["Do"])
      await inside((database) => library.insertQuests(database, "eve", [quest]))
      await inside(({ query }) =>
        query(
          `INSERT INTO clock_work.quests (id, owner, data) VALUES
             ('broken', 'eve', '{"id":"broken"}'),
             ('odd', 'eve', $1::jsonb)`,
          [
            JSON.stringify({
              ...quest,
              id: "odd",
              area: "space",
              due: "2026-02-31",
            }),
          ]
        )
      )
      const { quests } = await board("eve")
      assert.deepEqual(
        quests.map(({ id, area, due }) => [id, area, due]),
        [
          [quest.id, "study", null],
          ["odd", "other", null],
        ]
      )
    })

    it("keeps the talk with Pika, and what was taken of an offer", async () => {
      const offer = {
        quests: [draft("Licence", ["Papers"])],
        changes: [],
        remember: "Has an exam in May",
        taken: [],
      }
      const [said, answered] = await inside((database) =>
        library.keepTalk(database, "fay", "I'm behind on everything", {
          text: "Let's sort it.",
          by: "Gemini",
          offer,
        })
      )
      assert.ok(answered > said)
      await inside((database) =>
        library.markTaken(database, "fay", answered, ["0"])
      )
      await inside((database) =>
        library.markTaken(database, "fay", answered, ["remember"])
      )
      // Someone else's, and a message without an offer: nothing happens.
      await inside((database) =>
        library.markTaken(database, "bob", answered, ["9"])
      )
      await inside((database) =>
        library.markTaken(database, "fay", said, ["9"])
      )
      const talk = await inside((database) =>
        library.readTalk(database, "fay", 10)
      )
      assert.deepEqual(talk, [
        { id: said, who: "you", text: "I'm behind on everything" },
        {
          id: answered,
          who: "pika",
          text: "Let's sort it.",
          by: "Gemini",
          offer: { ...offer, taken: ["0", "remember"] },
        },
      ])
      await inside((database) => library.dropTalk(database, "fay"))
      assert.deepEqual(
        await inside((database) => library.readTalk(database, "fay", 10)),
        []
      )
    })

    it("moves everything of one account, and nothing twice", async () => {
      const quest = make("Moving", ["Pack", "Go"])
      await inside(async (database) => {
        await library.insertQuests(database, "gus", [quest])
        const outcome = tick(quest, quest.steps[0].id, true, TODAY)!
        await library.saveQuest(database, "gus", outcome.quest, 1, outcome)
        await library.saveAbout(database, "gus", "Likes lists")
        await library.keepTalk(database, "gus", "Hi", { text: "Hello" })
      })
      const before = await board("gus")
      const all = await inside((database) => library.takeAll(database, "gus"))
      await inside((database) => library.dropAll(database, "gus"))
      assert.equal((await board("gus")).totals.xp, 0)
      for (let round = 0; round < 2; round++)
        await inside((database) => library.putAll(database, "gus", all))
      assert.deepEqual(await board("gus"), before)
      const talk = await inside((database) =>
        library.readTalk(database, "gus", 10)
      )
      assert.deepEqual(
        talk.map(({ text }) => text),
        ["Hi", "Hello"]
      )
      // Bob shares the database, and still has his.
      assert.equal((await board("bob")).quests.length, 1)
    })
  }
)
