import assert from "node:assert/strict"
import net from "node:net"
import { after, before, describe, it } from "node:test"
import {
  checkVectorDatabase,
  explainPostgres,
  NO_VECTOR,
  PostgresError,
  withPostgres,
} from "./postgres"
import { publicAddressesOf } from "./lookup"
import { startTestPostgres } from "./test-postgres"

type TestPostgres = NonNullable<Awaited<ReturnType<typeof startTestPostgres>>>

const kindOf = (kind: string) => (error: unknown) =>
  error instanceof PostgresError && error.kind === kind

describe("a real Postgres", () => {
  let server: TestPostgres | null = null
  before(async () => {
    server = await startTestPostgres()
  })
  after(() => server?.stop())

  it("is recognised as a vector database", async (test) => {
    if (!server) return test.skip("The in-memory Postgres isn't installed")
    const check = await checkVectorDatabase(server.url, server.options)
    assert.ok(check.ok, check.ok ? "" : check.message)
    assert.match(check.note, /^Works: Postgres \d+ with pgvector [\d.]+$/)
  })

  it("answers queries, with values kept apart from the text", async (test) => {
    if (!server) return test.skip("The in-memory Postgres isn't installed")
    const rows = await withPostgres(
      server.url,
      ({ query }) =>
        query<{ said: string }>("SELECT $1::text AS said", [
          "'; DROP TABLE users; --",
        ]),
      server.options
    )
    assert.deepEqual(rows, [{ said: "'; DROP TABLE users; --" }])
  })

  it("keeps all of a change, or none of it", async (test) => {
    if (!server) return test.skip("The in-memory Postgres isn't installed")
    const count = await withPostgres(
      server.url,
      async (database) => {
        await database.query("CREATE TABLE kept (id int)")
        await database.together(() =>
          database.query("INSERT INTO kept VALUES (1)")
        )
        await assert.rejects(
          database.together(async () => {
            await database.query("INSERT INTO kept VALUES (2)")
            await database.query("INSERT INTO nowhere VALUES (3)")
          }),
          kindOf("query")
        )
        const [row] = await database.query<{ count: number }>(
          "SELECT count(*)::int AS count FROM kept"
        )
        return row.count
      },
      server.options
    )
    assert.equal(count, 1)
  })

  it("is cut off when it sends too much", async (test) => {
    if (!server) return test.skip("The in-memory Postgres isn't installed")
    await assert.rejects(
      withPostgres(
        server.url,
        async ({ query }) => {
          for (let at = 0; at < 200; at++)
            await query("SELECT repeat('a', 20000) AS much")
        },
        { ...server.options, mostBytes: 200_000 }
      ),
      /sent too much/
    )
  })
})

describe("a server that isn't what it should be", () => {
  /** Answers the first thing it is sent with `reply`, or not at all. */
  const listen = async (reply: string | null) => {
    const server = net.createServer((socket) => {
      socket.on("error", () => {})
      socket.once("data", () => {
        if (reply !== null) socket.write(reply)
      })
    })
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done))
    const { port } = server.address() as net.AddressInfo
    return {
      url: `postgresql://u:p@db.example.com:${port}/app`,
      close: () => server.close(),
    }
  }
  const options = { addresses: ["127.0.0.1"], connectWithinMs: 400 }

  it("is refused when it has no encryption", async () => {
    const { url, close } = await listen("N")
    const check = await checkVectorDatabase(url, options)
    close()
    assert.ok(!check.ok)
    assert.match(check.message, /doesn't offer an encrypted connection/)
  })

  it("is given up on when it says nothing", async () => {
    const { url, close } = await listen(null)
    const check = await checkVectorDatabase(url, options)
    close()
    assert.ok(!check.ok)
    assert.match(check.message, /did not answer/)
  })

  it("is never looked for on a private network", async () => {
    for (const host of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "::1"]) {
      const found = await publicAddressesOf(host)
      assert.ok(!found.ok && found.kind === "address", host)
    }
  })
})

describe("explaining what went wrong", () => {
  const at = { host: "db.example.com", port: 5432, database: "app" }
  const supabase = { ...at, host: "db.abcdefghijklmnopqrst.supabase.co" }
  const say = (error: object, target = at) => explainPostgres(error, target)

  it("knows the usual reasons", () => {
    const cases: [object, string, RegExp][] = [
      [{ code: "28P01", message: "x" }, "auth", /user name or password/],
      [
        { code: "XX000", message: "Tenant or user not found" },
        "auth",
        /Supabase doesn't know this project/,
      ],
      [{ code: "3D000", message: "x" }, "auth", /no database called “app”/],
      [
        { code: "53100", message: "project size limit (512 MB)" },
        "full",
        /full or over its plan: project size limit/,
      ],
      [
        { code: "0A000", message: 'extension "vector" is not available' },
        "missing",
        /doesn't have pgvector/,
      ],
      [{ code: "42501", message: "x" }, "auth", /may not make tables/],
      [{ code: "57P03", message: "x" }, "connect", /waking up/],
      [{ code: "ECONNRESET", message: "x" }, "connect", /still be waking up/],
      [{ message: "Query read timeout" }, "timeout", /too long/],
      [
        { code: "SELF_SIGNED_CERT_IN_CHAIN", message: "x" },
        "connect",
        /sslmode=no-verify/,
      ],
      [{ code: "ECONNREFUSED", message: "x" }, "connect", /refused/],
      [{ message: "timeout expired" }, "connect", /can be paused/],
      [{ code: "42P01", message: "no table" }, "query", /Postgres said/],
    ]
    for (const [error, kind, text] of cases) {
      const explained = say(error)
      assert.equal(explained.kind, kind, explained.message)
      assert.match(explained.message, text)
    }
    assert.match(NO_VECTOR, /Neon and Supabase/)
  })

  it("points to the pooler when Supabase's direct address can't be reached", () => {
    for (const code of ["ENETUNREACH", "ETIMEDOUT", "ECONNREFUSED"])
      assert.match(say({ code, message: "x" }, supabase).message, /pooler/)
    assert.doesNotMatch(
      say({ code: "28P01", message: "x" }, supabase).message,
      /pooler/
    )
  })
})
