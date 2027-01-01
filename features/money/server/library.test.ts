import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import {
  withPostgres,
  type Database,
} from "@/features/databases/server/postgres"
import { startTestPostgres } from "@/features/databases/server/test-postgres"
import type { PayeeDraft, PaymentDraft } from "../types"
import * as library from "./library"

const payee = (name: string, more: Partial<PayeeDraft> = {}): PayeeDraft => ({
  name,
  kind: "open",
  total: null,
  rates: [],
  dueDay: null,
  start: null,
  until: null,
  note: "",
  ...more,
})
const payment = (
  of: string,
  amount: number,
  more: Partial<PaymentDraft> = {}
): PaymentDraft => ({
  payee: of,
  amount,
  day: "2026-06-20",
  time: null,
  month: null,
  method: "",
  txn: "",
  google: "",
  paidTo: "",
  note: "",
  ...more,
})

const postgres = await startTestPostgres()

describe(
  "keeping payments in someone's own database",
  { skip: postgres ? false : "No test database here" },
  () => {
    const inside = <T>(work: (database: Database) => Promise<T>) =>
      withPostgres(
        postgres!.url,
        (database) => library.withTables(database, work),
        postgres!.options
      )
    before(async () => {
      assert.deepEqual(await inside((db) => library.readLedger(db, "nobody")), {
        payees: [],
        payments: [],
      })
      // Several pages that make the tables at once.
      await Promise.all([1, 2, 3].map(() => inside(library.prepare)))
    })
    after(() => postgres!.stop())

    it("keeps everything as it is, apart for each account", async () => {
      const rent = payee("Rent'; DROP TABLE x;--", {
        kind: "monthly",
        rates: [{ from: "2026-01", amount: 1200000 }],
        dueDay: 5,
        start: "2026-01",
      })
      const draft = payment("a-rent", 9_007_199_254, {
        time: "18:20",
        month: "2026-05",
        method: "Google Pay",
        txn: "617112345678",
        google: "CICAg",
        paidTo: "Ravi „K“",
        note: "Line\nbreak",
      })
      await inside(async (db) => {
        await library.insertPayee(db, "ann", "a-rent", rent)
        await library.insertPayment(db, "ann", "a1", draft, {
          source: "pika",
          file: "f1",
        })
        await library.insertPayee(db, "bob", "b-rent", payee("Bob's"))
      })
      const { payees, payments } = await inside((db) =>
        library.readLedger(db, "ann")
      )
      assert.equal(payees.length, 1)
      assert.deepEqual(
        { ...payees[0], createdAt: "", updatedAt: "" },
        { ...rent, id: "a-rent", createdAt: "", updatedAt: "" }
      )
      assert.match(payees[0].createdAt, /^\d{4}-\d\d-\d\dT[\d:.]+Z$/)
      assert.deepEqual(
        { ...payments[0], createdAt: "", updatedAt: "" },
        {
          ...draft,
          id: "a1",
          source: "pika",
          app: "",
          file: "f1",
          createdAt: "",
          updatedAt: "",
        }
      )
      // Nobody writes into, changes or deletes what is somebody else's.
      await inside(async (db) => {
        assert.equal(
          await library.insertPayment(db, "bob", "x", payment("a-rent", 1), {
            source: "you",
          }),
          null
        )
        assert.equal(await library.removePayment(db, "bob", "a1"), false)
        assert.equal(await library.updatePayment(db, "bob", "a1", draft), null)
        assert.equal(await library.removePayee(db, "bob", "a-rent"), false)
      })
    })

    it("refuses a transaction ID that is saved already, until it is deleted", async () => {
      const add = (id: string) =>
        inside((db) =>
          library.insertPayment(
            db,
            "ann",
            id,
            payment("a-rent", 5, { txn: "617112345678" }),
            { source: "you" }
          )
        )
      await assert.rejects(add("a2"), library.isTaken)
      const found = await inside((db) =>
        library.findByReference(db, "ann", { txn: "617112345678", google: "" })
      )
      assert.equal(found?.id, "a1")
      assert.match(found?.name ?? "", /^Rent/)
      await inside((db) => library.removePayment(db, "ann", "a1"))
      assert.ok(await add("a2"))
      await assert.rejects(
        inside((db) => library.restorePayment(db, "ann", "a1")),
        library.isTaken
      )
      // Two payments without an ID are not the same payment.
      await inside(async (db) => {
        for (const id of ["a3", "a4"])
          await library.insertPayment(db, "ann", id, payment("a-rent", 5), {
            source: "you",
          })
      })
    })

    it("deletes someone with their payments, and brings back just those", async () => {
      await inside(async (db) => {
        await library.insertPayee(db, "cat", "c", payee("Cook"))
        for (const id of ["c1", "c2"])
          await library.insertPayment(db, "cat", id, payment("c", 5), {
            source: "you",
          })
        await library.removePayment(db, "cat", "c1")
      })
      assert.ok(await inside((db) => library.removePayee(db, "cat", "c")))
      assert.deepEqual(await inside((db) => library.readLedger(db, "cat")), {
        payees: [],
        payments: [],
      })
      assert.ok(await inside((db) => library.restorePayee(db, "cat", "c")))
      const back = await inside((db) => library.readLedger(db, "cat"))
      assert.deepEqual(
        back.payments.map(({ id }) => id),
        ["c2"]
      )
    })

    it("tells another app every change once, deletions too", async () => {
      await inside(async (db) => {
        await library.insertPayee(db, "dan", "d", payee("Dan's"))
        for (let at = 0; at < 5; at++)
          await library.insertPayment(
            db,
            "dan",
            `d${at}`,
            payment("d", at + 1),
            { source: "api", app: "App", appKey: "k", externalId: `e${at}` }
          )
        await library.removePayment(db, "dan", "d1")
      })
      const seen: string[] = []
      let after: { at: string; id: string } | undefined
      for (;;) {
        const page = await inside((db) =>
          library.listPayments(db, "dan", { limit: 2, deleted: true, after })
        )
        if (!page.length) break
        seen.push(...page.map(({ id, deleted }) => (deleted ? `-${id}` : id)))
        const { cursor } = page.at(-1)!
        const at = cursor.indexOf("_")
        after = { at: cursor.slice(0, at), id: cursor.slice(at + 1) }
      }
      assert.deepEqual(seen, ["d0", "d2", "d3", "d4", "-d1"])
      const found = await inside((db) =>
        library.findForApi(db, "dan", { appKey: "k", externalId: "e3" })
      )
      assert.equal(found?.id, "d3")
      assert.equal(
        (await inside((db) => library.findPayee(db, "dan", { name: "dAN'S" })))
          ?.id,
        "d"
      )
    })

    it("keeps files byte by byte, and takes them out with their chat", async () => {
      const bytes = Buffer.from([0, 1, 2, 255, 254, 92, 39])
      await inside(async (db) => {
        for (const id of ["image", "voice", "proof"])
          await library.insertFile(db, "eve", { id, type: "image/png", bytes })
        await library.insertPayee(db, "eve", "e", payee("E"))
        await library.insertPayment(db, "eve", "e1", payment("e", 1), {
          source: "pika",
          file: "proof",
        })
        const voice = { file: "voice", seconds: 2, wave: [1, 2] }
        const turn = await library.keepTurn(
          db,
          "eve",
          { id: "chat", title: "First" },
          [
            {
              who: "you",
              text: "a",
              extra: { voice, image: { file: "image", seen: null } },
            },
            {
              who: "you",
              text: "b",
              extra: { image: { file: "proof", seen: null } },
            },
            {
              who: "pika",
              text: "c",
              extra: {
                cards: [
                  {
                    kind: "offer",
                    id: "0",
                    label: "x",
                    why: "",
                    state: "open",
                    change: { do: "remove", payment: "e1" },
                  },
                ],
              },
            },
          ]
        )
        assert.deepEqual(
          turn?.messages.map(({ text }) => text),
          ["a", "b", "c"]
        )
        assert.deepEqual(turn?.messages[0].voice, voice)
        const { id } = turn!.messages[2]
        // Pressing twice does it once.
        assert.equal(await library.settleCard(db, "eve", id, 0, "taken"), true)
        assert.equal(await library.settleCard(db, "eve", id, 0, "taken"), false)
        await library.markMade(db, "eve", id, 0, { payee: "e", payment: null })
        const [card] = (await library.findMessage(db, "eve", id))!.cards!
        assert.ok(card.kind === "offer" && card.made?.payee === "e")
        // Somebody else can't write in it, or read it.
        assert.equal(
          await library.keepTurn(db, "bob", { id: "chat", title: "" }, []),
          null
        )
        assert.deepEqual(await library.readMessages(db, "bob", "chat", 9), [])
      })
      assert.deepEqual(
        (await inside((db) => library.readFile(db, "eve", "image")))?.bytes,
        bytes
      )
      await inside((db) => library.removeChat(db, "eve", "chat"))
      const left = (id: string) =>
        inside((db) => library.readFile(db, "eve", id))
      assert.equal(await left("image"), null)
      assert.equal(await left("voice"), null)
      assert.ok(await left("proof"))
      await inside((db) => library.tidyUp(db, "eve"))
      assert.ok(await left("proof"))
    })
  }
)
