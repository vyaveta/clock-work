import assert from "node:assert/strict"
import { after, describe, it } from "node:test"
import { withPostgres } from "@/features/databases/server/postgres"
import { startTestPostgres } from "@/features/databases/server/test-postgres"
import * as library from "../server/library"
import { ApiError, answer, type Context } from "./core"
import { API_PATH, ENDPOINTS, endpointFor, type EndpointId } from "./endpoints"
import { curlOf, fieldsOf, markdownGuide, openApi } from "./guide"

const endpoint = (id: EndpointId) => ENDPOINTS.find((one) => one.id === id)!

describe("the list of endpoints", () => {
  it("has examples that it would take and give itself", () => {
    for (const { id, body, answer, example, query } of ENDPOINTS) {
      if (body) assert.ok(body.safeParse(example.body).success, id)
      const given = answer.safeParse(example.answer)
      assert.ok(given.success, `${id}: ${given.error?.message}`)
      if (query)
        assert.ok(
          query.safeParse(
            Object.fromEntries(
              new URLSearchParams(example.path?.split("?")[1] ?? "")
            )
          ).success,
          id
        )
    }
  })

  it("finds the right one for a request", () => {
    const at = (method: string, path: string) =>
      endpointFor(method, path.split("/"))
    assert.equal(at("GET", "me").match?.endpoint.id, "me")
    assert.equal(
      at("PATCH", "payments/x1").match?.endpoint.id,
      "change-payment"
    )
    assert.equal(at("PATCH", "payments/x1").match?.id, "x1")
    assert.equal(at("PUT", "payments").match, null)
    assert.deepEqual(at("PUT", "payments").methods, ["GET", "POST"])
    assert.equal(at("GET", "nothing").found, false)
    assert.equal(at("GET", "payments/x1/y").found, false)
  })

  it("refuses what it doesn't know, so a typing mistake is heard", () => {
    const { body, query } = {
      body: endpoint("add-payment").body!,
      query: endpoint("payments").query!,
    }
    const fine = { payee_name: "A", amount: 1, date: "2026-06-20" }
    assert.ok(body.safeParse(fine).success)
    for (const more of [
      { ammount: 2 },
      { amount: -1 },
      { amount: "5" },
      { date: "20/06/2026" },
      { date: "2026-02-30" },
      { time: "6:20 pm" },
    ])
      assert.ok(
        !body.safeParse({ ...fine, ...more }).success,
        JSON.stringify(more)
      )
    assert.ok(!query.safeParse({ limit: "0" }).success)
    assert.ok(!query.safeParse({ limit: "9999" }).success)
  })

  it("writes a guide and an OpenAPI file with all of them", () => {
    const base = "https://clock.example.com"
    const guide = markdownGuide(base)
    const file = openApi(base)
    for (const one of ENDPOINTS) {
      assert.ok(guide.includes(`${one.method} ${API_PATH}${one.path}\``))
      assert.ok(guide.includes(curlOf(one, base)))
      assert.ok(file.paths[one.path][one.method.toLowerCase()])
    }
    assert.ok(!JSON.stringify(file).includes("$ref"))
    assert.ok(!guide.includes("undefined"))
    const fields = fieldsOf(endpoint("add-payment").body)
    assert.deepEqual(
      fields.filter(({ isNeeded }) => isNeeded).map(({ name }) => name),
      ["amount", "date"]
    )
    for (const { name, type, about } of ENDPOINTS.flatMap(({ body, query }) => [
      ...fieldsOf(body),
      ...fieldsOf(query),
    ]))
      assert.ok(type && type !== "unknown" && about, name)
  })
})

const postgres = await startTestPostgres()

describe(
  "what another app can do",
  { skip: postgres ? false : "No test database here" },
  () => {
    after(() => postgres!.stop())

    const context = (more: Partial<Context> = {}): Context => ({
      owner: "ann",
      currency: "INR",
      today: "2026-06-21",
      key: { id: "k1", name: "Navneet's app", canWrite: true },
      ...more,
    })
    /** Asks as the route does: the request and the answer both have to fit what is documented. */
    async function ask(
      id: EndpointId,
      {
        at = "",
        body,
        query,
        by,
        justBefore,
      }: {
        at?: string
        body?: object
        query?: object
        by?: Partial<Context>
        /** Runs right before something is written. */
        justBefore?: () => Promise<unknown>
      } = {}
    ) {
      const it = endpoint(id)
      const result = await withPostgres(
        postgres!.url,
        (database) =>
          library.withTables(database, (ready) =>
            answer(
              justBefore
                ? {
                    ...ready,
                    together: async (work) => {
                      await justBefore()
                      return ready.together(work)
                    },
                  }
                : ready,
              context(by),
              id,
              {
                id: at,
                body: it.body ? it.body.parse(body ?? {}) : null,
                query: it.query ? it.query.parse(query ?? {}) : {},
              }
            )
          ),
        postgres!.options
      )
      const sent = JSON.parse(JSON.stringify(result.body))
      it.answer.parse(sent)
      return { status: result.status ?? 200, ...sent }
    }
    const fails = (work: Promise<unknown>, status: number) =>
      assert.rejects(
        work,
        (error) => error instanceof ApiError && error.status === status
      )

    it("adds a payment once, however often it is sent", async () => {
      const body = {
        external_id: "n1",
        payee_name: "Dentist",
        amount: 1000.5,
        date: "2026-06-20",
        time: "18:20",
        upi_transaction_id: "617112345678",
      }
      const first = await ask("add-payment", { body })
      assert.equal(first.status, 201)
      assert.equal(first.created, true)
      assert.equal(first.data.amount, 1000.5)
      assert.equal(first.data.source, "api")
      const second = await ask("add-payment", { body })
      assert.deepEqual(
        [second.status, second.created, second.data.id],
        [200, false, first.data.id]
      )
      // Two requests at the same moment: this one looked before the other had written.
      const twin = { ...body, external_id: "n2", upi_transaction_id: null }
      let other = ""
      const late = await ask("add-payment", {
        body: twin,
        justBefore: async () => {
          other = (await ask("add-payment", { body: twin })).data.id
        },
      })
      assert.deepEqual([late.created, late.data.id], [false, other])
      // The name was only made once, also when it is written otherwise.
      await ask("add-payment", {
        body: { payee_name: "DENTIST", amount: 5, date: "2026-06-20" },
      })
      const { data } = await ask("payees")
      assert.equal(data.length, 1)
      assert.equal(data[0].paid, 2006)
    })

    it("recognises a transfer that Pika saved before", async () => {
      const id = await withPostgres(
        postgres!.url,
        async (database) => {
          const payee = await library.findPayee(database, "ann", {
            name: "dentist",
          })
          const made = await library.insertPayment(
            database,
            "ann",
            "from-pika",
            {
              payee: payee!.id,
              amount: 50000,
              day: "2026-06-01",
              time: null,
              month: null,
              method: "",
              txn: "",
              google: "CICAgPika",
              paidTo: "",
              note: "",
            },
            { source: "pika" }
          )
          return made!.id
        },
        postgres!.options
      )
      const sent = await ask("add-payment", {
        body: {
          external_id: "n9",
          payee_name: "Dentist",
          amount: 500,
          date: "2026-06-01",
          google_transaction_id: "CICAgPika",
        },
      })
      assert.deepEqual([sent.created, sent.data.id], [false, id])
      assert.equal(sent.data.external_id, "n9")
      assert.equal(sent.data.source, "pika")
    })

    it("changes and deletes, and says so to whoever asks later", async () => {
      const { next_cursor } = await ask("payments", { query: { limit: "200" } })
      const quiet = await ask("payments", { query: { cursor: next_cursor } })
      assert.deepEqual(quiet.data, [])
      assert.equal(quiet.next_cursor, next_cursor)

      const made = await ask("add-payment", {
        body: { payee_name: "Dentist", amount: 7, date: "2026-06-02" },
      })
      const at = made.data.id
      const changed = await ask("change-payment", {
        at,
        body: { amount: 8, month: "2026-06", time: "09:00" },
      })
      assert.equal(changed.data.amount, 8)
      assert.equal(changed.data.date, "2026-06-02")
      const emptied = await ask("change-payment", { at, body: { month: null } })
      assert.deepEqual([emptied.data.month, emptied.data.time], [null, "09:00"])
      assert.equal((await ask("delete-payment", { at })).data.deleted, true)
      assert.equal((await ask("delete-payment", { at })).data.deleted, true)
      await fails(ask("change-payment", { at, body: { amount: 9 } }), 404)

      const news = await ask("payments", {
        query: { cursor: next_cursor, include_deleted: "true" },
      })
      assert.deepEqual(
        news.data.map(({ id, deleted }: { id: string; deleted: boolean }) => [
          id,
          deleted,
        ]),
        [[at, true]]
      )
    })

    it("keeps months, and refuses what makes no sense", async () => {
      const rent = await ask("add-payee", {
        body: {
          name: "Rent",
          type: "monthly",
          monthly_amount: 12000,
          due_day: 5,
          start_month: "2026-04",
        },
      })
      const at = rent.data.id
      await ask("add-payment", {
        body: { payee_id: at, amount: 12000, date: "2026-05-02" },
      })
      assert.deepEqual((await ask("payee", { at })).data.overdue_months, [
        "2026-05",
        "2026-06",
      ])
      const raised = await ask("change-payee", {
        at,
        body: { monthly_amount: 13000, from_month: "2026-06" },
      })
      assert.equal(raised.data.monthly_amount, 13000)
      await fails(
        ask("add-payee", { body: { name: "rent", type: "open" } }),
        409
      )
      await fails(ask("add-payee", { body: { name: "X", type: "total" } }), 400)
      const pay = { payee_id: at, amount: 1, date: "2026-06-20" }
      await fails(
        ask("add-payment", { body: { ...pay, date: "2026-06-25" } }),
        400
      )
      await fails(ask("add-payment", { body: { ...pay, amount: 1.005 } }), 400)
      await fails(
        ask("add-payment", { body: { ...pay, payee_id: "nobody" } }),
        404
      )
      await fails(
        ask("add-payment", { body: { ...pay, payee_name: "Both" } }),
        400
      )
      await fails(ask("payments", { query: { cursor: "'; DROP" } }), 400)
      await fails(
        ask("payments", { query: { cursor: "2026-99-99T00:00:00.000000_x" } }),
        400
      )
    })

    it("never shows one person's payments to another", async () => {
      const { data } = await ask("payments", { query: {} })
      const by = { owner: "bob" }
      assert.deepEqual((await ask("payees", { by })).data, [])
      assert.deepEqual((await ask("payments", { by })).data, [])
      await fails(ask("payment", { at: data[0].id, by }), 404)
      await fails(ask("delete-payment", { at: data[0].id, by }), 404)
      await fails(
        ask("add-payment", {
          by,
          body: { payee_id: data[0].payee_id, amount: 1, date: "2026-06-01" },
        }),
        404
      )
    })
  }
)
