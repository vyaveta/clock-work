import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  isDirectSupabase,
  maskPostgresUrl,
  parsePostgresUrl,
  type PostgresTarget,
} from "./postgres"

const NEON =
  "postgresql://alex:AbC123dEf@ep-cool-darkness-a1b2c3d4-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
const POOLER =
  "postgresql://postgres.abcdefghijklmnopqrst:s3cret@aws-0-us-east-1.pooler.supabase.com:5432/postgres"

const read = (text: string): PostgresTarget => {
  const parsed = parsePostgresUrl(text)
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.message)
  return parsed.target
}
const refused = (text: string) => {
  const parsed = parsePostgresUrl(text)
  assert.ok(!parsed.ok, `${text} was accepted`)
  return parsed.message
}

describe("reading a Postgres connection URL", () => {
  it("reads what Neon and Supabase hand out", () => {
    assert.deepEqual(read(NEON), {
      host: "ep-cool-darkness-a1b2c3d4-pooler.us-east-2.aws.neon.tech",
      port: 5432,
      user: "alex",
      password: "AbC123dEf",
      database: "neondb",
      verified: true,
    })
    assert.deepEqual(read(POOLER), {
      host: "aws-0-us-east-1.pooler.supabase.com",
      port: 5432,
      user: "postgres.abcdefghijklmnopqrst",
      password: "s3cret",
      database: "postgres",
      verified: true,
    })
    assert.equal(read(POOLER.replace(":5432", ":6543")).port, 6543)
  })

  it("takes the URL out of a psql command or a line of an .env file", () => {
    for (const pasted of [
      `psql '${NEON}'`,
      `psql "${NEON}"`,
      `DATABASE_URL="${NEON}"`,
      `DATABASE_URL=${NEON}`,
      `  ${NEON}\n`,
    ]) {
      const parsed = parsePostgresUrl(pasted)
      assert.ok(parsed.ok, pasted)
      assert.equal(parsed.url, NEON)
    }
  })

  it("reads passwords with symbols in them, encoded or not", () => {
    for (const [typed, password] of [
      ["p%40ss%2Fword", "p@ss/word"],
      ["p@ss/w#rd?x:y", "p@ss/w#rd?x:y"],
      ["100%", "100%"],
    ])
      assert.equal(
        read(`postgresql://u:${typed}@db.example.com/app`).password,
        password
      )
  })

  it("only skips the check of the certificate when asked to", () => {
    const at = "postgresql://u:p@db.example.com/app"
    assert.equal(read(`${at}?sslmode=no-verify`).verified, false)
    assert.equal(read(`${at}?a=1&sslmode=no-verify&b=2`).verified, false)
    for (const mode of ["disable", "require", "verify-full", "no-verifying"])
      assert.equal(read(`${at}?sslmode=${mode}`).verified, true, mode)
  })

  it("says what is wrong with one that can't work", () => {
    const cases: [string, RegExp][] = [
      ["", /Paste the connection URL/],
      ["https://abc.supabase.co", /web address.*Press Connect/],
      ["jdbc:postgresql://h.example.com/db?user=u", /version for Java/],
      ["mysql://u:p@h.example.com/db", /starts with postgresql/],
      ["postgresql://h.example.com/db", /no user name/],
      ["postgresql://u@h.example.com/db", /no password/],
      ["postgresql://u:p@h.example.com", /name of the database/],
      ["postgresql://u:p@/db", /no host/],
      ["postgresql://u:p@localhost/db", /your own computer or network/],
      ["postgresql://u:p@10.0.0.4/db", /your own computer or network/],
      ["postgresql://u:p@db.internal/db", /your own computer or network/],
      ["postgresql://u:p@h.example.com:99999/db", /not a valid port/],
      ["postgresql://u:****@h.example.com/db", /password is hidden/],
      ["postgresql://u:[YOUR-PASSWORD]@h.example.com/db", /in brackets/],
      ["postgresql://u:%00x@h.example.com/db", /can't be used here/],
    ]
    for (const [text, message] of cases) assert.match(refused(text), message)
  })

  it("never repeats a password", () => {
    for (const text of [
      "postgresql://u:[hunter2]@h.example.com/db",
      "postgresql://u:hunter2@localhost/db",
      "postgresql://u:hunter2@h.example.com",
    ])
      assert.ok(!refused(text).includes("hunter2"), text)
    for (const text of [NEON, POOLER])
      assert.ok(!maskPostgresUrl(read(text)).includes(read(text).password))
  })

  it("keeps apart what is told apart by the user or the port", () => {
    assert.equal(
      maskPostgresUrl(read(NEON)),
      "postgresql://ep-cool-darkness-a1b2c3d4-pooler.us-east-2.aws.neon.tech/neondb"
    )
    assert.equal(
      maskPostgresUrl(read(POOLER.replace(":5432", ":6543"))),
      "postgresql://postgres.abcdefghijklmnopqrst@aws-0-us-east-1.pooler.supabase.com:6543/postgres"
    )
  })

  it("knows Supabase's direct address, which needs IPv6", () => {
    assert.ok(isDirectSupabase("db.abcdefghijklmnopqrst.supabase.co"))
    assert.ok(!isDirectSupabase("aws-0-us-east-1.pooler.supabase.com"))
    assert.ok(!isDirectSupabase("db.example.com"))
  })
})
