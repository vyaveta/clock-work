import assert from "node:assert/strict"
import { describe, it } from "node:test"
import * as locks from "./lib/crypto"
import { EMPTY, entryFrom, masterProblem, readEntry } from "./lib/entry"
import {
  NO_TRIES,
  isWaiting,
  spendOne,
  triesLeft,
  waitText,
} from "./server/tries"
import type { QuestionsAsked } from "./types"

const PASSWORD = "seven green turtles"
const QUESTIONS = ["Letter?", "Fruit?", "Colour?"]
const ANSWERS = ["A", "Mango", "Blue"]
const recovery = locks.newRecoveryKey()
const made = await locks.newVault({
  password: PASSWORD,
  recovery,
  questions: QUESTIONS,
  answers: ANSWERS,
})
const { raw, vault, setup } = made
const asked: QuestionsAsked = setup
/** The server: its half for the right proof, and nothing for another. */
const server = async (proof: string) => {
  if (proof !== setup.proof) throw new Error("wrong")
  return setup.share
}
const entry = entryFrom(
  { ...EMPTY, name: "Goibibo", secret: "xyz333" },
  null,
  "2027-01-01T00:00:00.000Z"
)
const flip = (text: string) => (text[0] === "A" ? "B" : "A") + text.slice(1)

describe("the three ways into a vault", () => {
  it("opens with the master password, and with no other", async () => {
    assert.deepEqual(await locks.openWithMaster(vault, PASSWORD), raw)
    for (const wrong of [PASSWORD.toUpperCase(), `${PASSWORD} `, ""])
      assert.equal(await locks.openWithMaster(vault, wrong), null)
  })

  it("opens with the recovery key, however it is typed", async () => {
    assert.match(recovery, /^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/)
    for (const typed of [
      recovery,
      recovery.toLowerCase().replaceAll("-", " "),
      recovery.replaceAll("0", "O").replaceAll("1", "l"),
    ])
      assert.deepEqual(await locks.openWithRecovery(vault, typed), raw)
    assert.equal(await locks.openWithRecovery(vault, "AAAA"), null)
    assert.equal(
      await locks.openWithRecovery(vault, locks.newRecoveryKey()),
      null
    )
  })

  it("opens with the three answers, whatever their capitals and spaces", async () => {
    for (const answers of [ANSWERS, [" a ", "MANGO!", "blue."]])
      assert.deepEqual(
        await locks.openWithQuestions(vault, asked, answers, server),
        raw
      )
  })

  it("needs all three, in their order", async () => {
    for (const answers of [
      ["A", "Mango", "Red"],
      ["Mango", "A", "Blue"],
      ["AMango", "", "Blue"],
    ])
      await assert.rejects(
        locks.openWithQuestions(vault, asked, answers, server),
        /wrong/
      )
  })

  it("can't be opened with the right answers alone: the server's half is needed", async () => {
    const guessed = async () => locks.toText(locks.randomBytes(32))
    assert.equal(
      await locks.openWithQuestions(vault, asked, ANSWERS, guessed),
      null
    )
  })

  it("keeps the marks of letters in an answer", () => {
    assert.equal(locks.plainAnswer(" മാമ്പഴം "), "മാമ്പഴം")
    assert.notEqual(locks.plainAnswer("മാമ്പഴം"), locks.plainAnswer("മമപഴ"))
    assert.equal(locks.plainAnswer("🍋"), "🍋")
  })

  it("has nothing readable in what is sent", () => {
    const sent = JSON.stringify({ vault, setup, opened: made.opened })
    for (const secret of [
      PASSWORD,
      recovery,
      recovery.replaceAll("-", ""),
      "Mango",
      "mango",
      locks.toText(raw),
    ])
      assert.ok(!sent.includes(secret))
  })

  it("refuses a lock that was made weaker", async () => {
    const weak = {
      ...vault,
      locks: { ...vault.locks, master: { ...vault.locks.master, rounds: 1 } },
    }
    await assert.rejects(locks.openWithMaster(weak, PASSWORD))
  })

  it("opens with a new password afterwards, and not with the old one", async () => {
    const master = await locks.lockWithMaster(raw, vault.id, "nine red kites")
    const changed = { ...vault, locks: { ...vault.locks, master } }
    assert.deepEqual(await locks.openWithMaster(changed, "nine red kites"), raw)
    assert.equal(await locks.openWithMaster(changed, PASSWORD), null)
    assert.deepEqual(await locks.openWithRecovery(changed, recovery), raw)
  })
})

describe("entries", () => {
  it("come back as they were", async () => {
    const key = await locks.openKey(raw, vault.id)
    const locked = await locks.lockEntry(key, entry, "one", 1)
    assert.ok(!JSON.stringify(locked).includes("Goibibo"))
    assert.deepEqual(await locks.unlockEntry(key, locked), {
      ...entry,
      id: "one",
      version: 1,
    })
  })

  it("are as long as each other, whatever is in them", async () => {
    const key = await locks.openKey(raw, vault.id)
    const long = { ...entry, secret: "a".repeat(60) }
    const [a, b] = await Promise.all([
      locks.lockEntry(key, entry, "one", 1),
      locks.lockEntry(key, long, "one", 1),
    ])
    assert.equal(a.data.length, b.data.length)
  })

  it("don't open when they were changed, moved or put in another vault", async () => {
    const key = await locks.openKey(raw, vault.id)
    const locked = await locks.lockEntry(key, entry, "one", 2)
    for (const other of [
      { ...locked, data: flip(locked.data) },
      { ...locked, id: "two" },
      { ...locked, version: 1 },
    ])
      assert.equal(await locks.unlockEntry(key, other), null)
    const elsewhere = await locks.openKey(raw, "another")
    assert.equal(await locks.unlockEntry(elsewhere, locked), null)
  })

  it("keep the password they had before", () => {
    const changed = entryFrom({ ...entry, secret: "new" }, entry, "later")
    assert.deepEqual(changed.before, [{ secret: "xyz333", until: "later" }])
    assert.deepEqual(
      entryFrom({ ...changed, note: "x" }, changed, "x").before,
      changed.before
    )
  })

  it("open when something is missing in them", () => {
    assert.equal(readEntry(`{"name":"A"}`)?.kind, "secret")
    assert.equal(readEntry("nothing"), null)
  })
})

describe("passwords", () => {
  it("refuses a master password that is easy to guess", () => {
    for (const weak of ["short", "aaaaaaaaaaaa", "abcabcabcabc", "MyPassword1"])
      assert.ok(masterProblem(weak, 10), weak)
    assert.equal(masterProblem(PASSWORD, 10), null)
  })

  it("makes strong ones, and never the same", () => {
    const all = Array.from({ length: 200 }, () => locks.makePassword())
    assert.equal(new Set(all).size, 200)
    for (const one of all) {
      assert.equal(one.length, 20)
      for (const set of [/[a-z]/, /[A-Z]/, /\d/, /[^\w]|_/])
        assert.match(one, set)
    }
  })
})

describe("tries at the questions", () => {
  const HOUR = 60 * 60_000
  it("stops after five, for longer each time", () => {
    let tries = NO_TRIES
    let now = 0
    for (const days of [1, 2, 4, 7, 7]) {
      for (let left = 5; left > 0; left--) {
        assert.equal(triesLeft(tries, now), left)
        assert.ok(!isWaiting(tries, now))
        tries = spendOne(tries, now)
      }
      assert.ok(isWaiting(tries, now))
      assert.equal(tries.until - now, days * 24 * HOUR)
      now = tries.until
    }
  })
  it("says how long in words", () => {
    assert.equal(waitText(HOUR, 0), "in 1 hour")
    assert.equal(waitText(24 * HOUR, 0), "in 24 hours")
    assert.equal(waitText(7 * 24 * HOUR, 0), "in 7 days")
  })
})
