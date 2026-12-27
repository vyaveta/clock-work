/** What the Browser page and the program agree on: run with `npm run test:live-browser`. */
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { fitSize, livePorts, readTyped, viewerMessage } from "./protocol"
import { isTicketOf, makeTicket } from "./ticket"

process.env.BETTER_AUTH_SECRET = "only-for-this-test"

const search = (text: string) =>
  `https://duckduckgo.com/?q=${encodeURIComponent(text)}`

describe("what is typed in the address bar", () => {
  it("opens web addresses, and searches for anything else", () => {
    for (const [typed, opened] of [
      ["shop.realmadrid.com", "https://shop.realmadrid.com/"],
      ["  https://example.com/a?b=c#d ", "https://example.com/a?b=c#d"],
      ["http://example.com", "http://example.com/"],
      ["example.com:8080/x", "https://example.com:8080/x"],
      ["real madrid shirt", search("real madrid shirt")],
      ["shirts", search("shirts")],
      ["what is example.com", search("what is example.com")],
      ["C++", search("C++")],
    ])
      assert.equal(readTyped(typed), opened, typed)
    assert.equal(readTyped("   "), null)
  })

  it("never opens files, scripts or the browser's own pages", () => {
    for (const typed of [
      "file:///C:/Windows/win.ini",
      "javascript:alert(1)",
      "chrome://settings",
      "data:text/html,hello",
      "view-source:https://example.com",
      "https://user:password@example.com",
      "C:\\Windows\\win.ini",
    ])
      assert.match(readTyped(typed)!, /^https:\/\/duckduckgo\.com\//, typed)
  })
})

describe("the connection", () => {
  it("uses the same few ports for an app, below those a system hands out", () => {
    const ports = livePorts("https://clock-work.example.com")
    assert.deepEqual(ports, livePorts("https://clock-work.example.com"))
    assert.equal(new Set(ports).size, 3)
    for (const port of ports) assert.ok(port >= 20_000 && port < 30_000)
    assert.notDeepEqual(ports, livePorts("http://localhost:3000"))
  })

  it("keeps the size within what a computer can stream, in the same shape", () => {
    assert.deepEqual(fitSize(375, 600), { width: 500, height: 800 })
    assert.deepEqual(fitSize(2_560, 1_300), { width: 1_920, height: 975 })
    assert.deepEqual(fitSize(5_000, 10), { width: 1_920, height: 240 })
    assert.deepEqual(fitSize(1_000.4, 700), { width: 1_000, height: 700 })
  })

  it("takes only what is on the list", () => {
    const mouse = {
      t: "mouse",
      what: "down",
      x: 1,
      y: 2,
      button: "left",
      held: 1,
      clicks: 1,
      modifiers: 0,
    }
    assert.ok(viewerMessage.safeParse(mouse).success)
    for (const odd of [
      { ...mouse, x: "1" },
      { ...mouse, x: null },
      { t: "run", script: "alert(1)" },
      { t: "go" },
      { t: "text", text: "x".repeat(50_001) },
      null,
    ])
      assert.ok(!viewerMessage.safeParse(odd).success)
  })
})

describe("the ticket", () => {
  it("is good for one account, for a minute", () => {
    const now = Date.now()
    const ticket = makeTicket("anna", now)
    assert.ok(isTicketOf("anna", ticket, now + 59_000))
    assert.ok(!isTicketOf("ben", ticket, now))
    assert.ok(!isTicketOf("anna", ticket, now + 61_000))
    assert.notEqual(ticket, makeTicket("anna", now))
  })

  it("can't be changed or made up, or used on another copy of the app", () => {
    const ticket = makeTicket("anna")
    const [until, once, signature] = ticket.split(".")
    for (const wrong of [
      [Number(until) + 1_000, once, signature].join("."),
      [until, "other", signature].join("."),
      [until, once].join("."),
      `${ticket}.more`,
      "",
      "..",
    ])
      assert.ok(!isTicketOf("anna", wrong), wrong)
    process.env.VERCEL_ENV = "preview"
    try {
      assert.ok(!isTicketOf("anna", ticket))
    } finally {
      delete process.env.VERCEL_ENV
    }
  })
})
