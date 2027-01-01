import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { EMPTY } from "./lib/entry"
import { pick, search } from "./lib/find"
import { covered, understand } from "./lib/read"
import { knownName, likeness } from "./lib/words"
import type { Saved } from "./types"

/** What is understood of a sentence that has something to save: name, secret, and the rest where it matters. */
const SAVES: Record<
  string,
  { name: string; secret: string; kind?: string; username?: string }
> = {
  "hey, my password for go Bibo is xyz333": {
    name: "Goibibo",
    secret: "xyz333",
  },
  "my go bibo password is xyz333": { name: "Goibibo", secret: "xyz333" },
  "my pasword for gobibo is xyz333": { name: "Goibibo", secret: "xyz333" },
  "xyz333 is my password for goibibo": { name: "Goibibo", secret: "xyz333" },
  "save xyz333 as my goibibo password": { name: "Goibibo", secret: "xyz333" },
  "save goibibo password xyz333": { name: "Goibibo", secret: "xyz333" },
  "for goibibo my password is xyz333": { name: "Goibibo", secret: "xyz333" },
  "my password is xyz333 for goibibo": { name: "Goibibo", secret: "xyz333" },
  "goibibo password: xyz333": { name: "Goibibo", secret: "xyz333" },
  "password for goibibo = xyz333": { name: "Goibibo", secret: "xyz333" },
  "I made an account on goibibo and the password is xyz333": {
    name: "Goibibo",
    secret: "xyz333",
  },
  "change my goibibo password to New!456": {
    name: "Goibibo",
    secret: "New!456",
  },
  "I changed the password for goibibo to New!456": {
    name: "Goibibo",
    secret: "New!456",
  },
  "I forgot my goibibo password, the new password for goibibo is abc999": {
    name: "Goibibo",
    secret: "abc999",
  },
  "goibibo: ada@example.com / xyz333": {
    name: "Goibibo",
    secret: "xyz333",
    username: "ada@example.com",
  },
  "my netflix username is ada@example.com and password is Pop-Corn7": {
    name: "Netflix",
    secret: "Pop-Corn7",
    username: "ada@example.com",
  },
  "my password for netflix is Pop-Corn7 and my username is ada": {
    name: "Netflix",
    secret: "Pop-Corn7",
    username: "ada",
  },
  "the pin for sbi atm is 4821": {
    name: "SBI ATM",
    secret: "4821",
    kind: "pin",
  },
  "my home wifi password is mango tree 12": {
    name: "Home wifi",
    secret: "mango tree 12",
    kind: "wifi",
  },
  "wifi password is mangotree12": {
    name: "Wi-Fi",
    secret: "mangotree12",
    kind: "wifi",
  },
  "remember that my passport number is M1234567": {
    name: "Passport number",
    secret: "M1234567",
    kind: "secret",
  },
  // To the letter, whatever is in it.
  "my password for gmail is pass word:is=for": {
    name: "Gmail",
    secret: "pass word:is=for",
  },
  "my gmail password is passw0rd": { name: "Gmail", secret: "passw0rd" },
  "my gmail password is “Xy 9$”": { name: "Gmail", secret: "Xy 9$" },
  "my gmail password is C:\\new=1": { name: "Gmail", secret: "C:\\new=1" },
}

describe("sentences with something to save", () => {
  for (const [said, wanted] of Object.entries(SAVES))
    it(said, () => {
      const found = understand(said)
      assert.equal(found.do, "save", JSON.stringify(found))
      if (found.do !== "save") return
      const { name, secret, kind, username } = found.draft
      assert.deepEqual(
        { name, secret, kind, username },
        {
          name: wanted.name,
          secret: wanted.secret,
          kind: wanted.kind ?? "password",
          username: wanted.username ?? "",
        }
      )
    })

  it("says what the name was before it was put right", () => {
    const found = understand("my password for go Bibo is xyz333")
    assert.ok(found.do === "save" && found.written === "go Bibo")
    const right = understand("my password for Goibibo is xyz333")
    assert.ok(right.do === "save" && right.written === null)
  })

  it("keeps a full stop, and offers the password without it", () => {
    const found = understand("my gmail password is abc123.")
    assert.ok(found.do === "save")
    assert.equal(found.draft.secret, "abc123.")
    assert.deepEqual(found.others, ["abc123"])
  })

  it("doesn't take what comes after it for the password, and offers it", () => {
    const found = understand("my gmail password is abc123 please remember it")
    assert.ok(found.do === "save")
    assert.equal(found.draft.secret, "abc123")
    assert.deepEqual(found.others, ["abc123 please remember it"])
  })

  it("keeps anything else as a private note", () => {
    const found = understand("remember that the spare key is under the red pot")
    assert.ok(found.do === "save" && found.draft.kind === "note")
    assert.match(found.draft.note, /under the red pot/)
  })

  it("covers the secret in what is shown of the conversation", () =>
    assert.equal(
      covered("my password for x is a.b*c", ["a.b*c"]),
      "my password for x is ••••••"
    ))
})

describe("questions and orders", () => {
  for (const said of [
    "what's my password for goibibo",
    "what is the password for go bibo?",
    "hey, so I'm trying to log into my goibibo, so what's the password of this",
    "show me the goibibo password",
    "I forgot my goibibo password",
    "I need to log in to goibibo",
    "goibibo password?".replace("?", " what is it"),
  ])
    it(said, () => assert.equal(understand(said).do, "ask"))

  for (const [said, wanted] of Object.entries({
    "what is my username for goibibo": "username",
    "what is my username and password for goibibo": "secret",
  }))
    it(said, () => {
      const found = understand(said)
      assert.ok(found.do === "ask" && found.want === wanted)
    })

  for (const [said, wanted] of Object.entries({
    "list everything": "list",
    "show all my passwords": "list",
    "delete my goibibo password": "remove",
    "make a strong password for netflix": "make",
    lock: "lock",
    help: "help",
    goibibo: "unsure",
  }))
    it(said, () => assert.equal(understand(said).do, wanted))
})

let ids = 0
const saved = (name: string, more: Partial<Saved> = {}): Saved => ({
  ...EMPTY,
  name,
  secret: "x",
  before: [],
  changed: "",
  id: `e${++ids}`,
  version: 1,
  ...more,
})

describe("finding what was asked for", () => {
  const entries = [
    saved("Goibibo"),
    saved("Gmail", { username: "ada@example.com" }),
    saved("Work Gmail", { username: "ada@work.example" }),
    saved("Netflix", { note: "shared with the family" }),
    saved("SBI ATM", { kind: "pin" }),
    saved("SBI"),
    saved("Home wifi", { kind: "wifi" }),
  ]
  const one = (query: string) => {
    const found = pick(entries, query)
    return "one" in found
      ? found.one.name
      : found.some.map(({ name }) => name).join("|")
  }
  for (const [query, name] of Object.entries({
    "what's my password for goibibo": "Goibibo",
    "hey, so I'm trying to log into my go bibo, so what's the password of this":
      "Goibibo",
    "gobibo password": "Goibibo",
    "password for netflx": "Netflix",
    "what is my work gmail password": "Work Gmail",
    "what is my gmail password": "Gmail",
    "sbi atm pin": "SBI ATM",
    "what's the wifi password": "Home wifi",
  }))
    it(query, () => assert.equal(one(query), name))

  it("finds nothing for what isn't there", () =>
    assert.deepEqual(search(entries, "what is my hdfc password"), []))

  it("doesn't take one short name for another", () => {
    assert.equal(likeness("sbi", "sbl"), 0)
    assert.equal(knownName("gole"), null)
    assert.equal(knownName("gmial"), "Gmail")
  })
})
