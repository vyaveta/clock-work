/** The page's side of the live browser: run with `npm run test:live-browser`. The program is stood in for. */
import assert from "node:assert/strict"
import { afterEach, beforeEach, describe, it } from "node:test"
import {
  CLOSED,
  livePorts,
  viewerMessage,
  type ProgramMessage,
} from "../protocol"
import { LiveConnection } from "./connection"
import { createClickCounter, readKey, wheelPixels } from "./input"

const origin = "https://clock-work.example.com"
const hello = { width: 800, height: 600, density: 1, language: "en" }

class Socket extends EventTarget {
  static OPEN = 1
  static made: Socket[] = []
  readyState = 0
  sent: { t: string }[] = []
  constructor(
    readonly url: string,
    readonly protocols: string[]
  ) {
    super()
    Socket.made.push(this)
  }
  send(data: string) {
    assert.ok(viewerMessage.safeParse(JSON.parse(data)).success, data)
    this.sent.push(JSON.parse(data))
  }
  close() {
    this.readyState = 3
  }
  accept() {
    this.readyState = 1
    this.dispatchEvent(new Event("open"))
  }
  refuse() {
    this.readyState = 3
    this.dispatchEvent(new Event("error"))
  }
  say(message: ProgramMessage | Blob) {
    const data = message instanceof Blob ? message : JSON.stringify(message)
    this.dispatchEvent(new MessageEvent("message", { data }))
  }
  end(code: number, reason = "") {
    this.readyState = 3
    this.dispatchEvent(Object.assign(new Event("close"), { code, reason }))
  }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 5))

describe("the connection to the program", () => {
  const real = globalThis.WebSocket
  beforeEach(() => {
    Socket.made = []
    Object.assign(globalThis, {
      WebSocket: Socket,
      window: { location: { origin } },
    })
  })
  afterEach(() => {
    Object.assign(globalThis, { WebSocket: real })
    Reflect.deleteProperty(globalThis, "window")
  })

  async function open(to?: string) {
    const connection = new LiveConnection()
    void connection.open({ ticket: async () => "ticket", hello, to })
    await settle()
    const [first, second, third] = Socket.made.slice(-3)
    first.refuse()
    third.refuse()
    second.accept()
    await settle()
    return { connection, program: second }
  }

  it("finds the program on one of its ports, and shows it the ticket", async () => {
    const { connection, program } = await open("example.com")
    assert.deepEqual(
      Socket.made.map(({ url }) => url),
      livePorts(origin).map((port) => `ws://127.0.0.1:${port}/live`)
    )
    assert.equal(program.protocols[1], "ticket")
    assert.equal(connection.state.phase, "opening")
    program.say({ t: "ready", width: 800, height: 600 })
    // The size changes later as well, and that is no reason to open the address again.
    program.say({ t: "ready", width: 700, height: 500 })
    assert.equal(connection.state.phase, "open")
    assert.deepEqual(connection.state.size, { width: 700, height: 500 })
    assert.deepEqual(program.sent, [
      { t: "hello", ...hello },
      { t: "go", to: "example.com" },
    ])
  })

  it("says why it could not open", async () => {
    const missing = new LiveConnection()
    void missing.open({ ticket: async () => "ticket", hello })
    await settle()
    Socket.made.forEach((socket) => socket.refuse())
    await settle()
    assert.equal(missing.state.ended?.why, "missing")

    const { connection, program } = await open()
    program.end(CLOSED.refused, "Another account.")
    assert.deepEqual(connection.state.ended, {
      why: "refused",
      text: "Another account.",
    })

    const offline = new LiveConnection()
    await offline.open({
      ticket: () => Promise.reject(new Error("No internet")),
      hello,
    })
    assert.deepEqual(offline.state.ended, { why: "other", text: "No internet" })
  })

  it("asks for the next picture once one is drawn, and keeps the latest for a view that comes later", async () => {
    const { connection, program } = await open()
    const one = new Blob(["1"])
    const two = new Blob(["2"])
    program.say(one)
    await settle()
    const drawn: Blob[] = []
    let release = () => {}
    const hide = connection.show(async (picture) => {
      drawn.push(picture)
      await new Promise<void>((resolve) => (release = resolve))
    })
    assert.equal(drawn.length, 1)
    const count = () => program.sent.filter(({ t }) => t === "drawn").length
    assert.equal(count(), 1)
    program.say(two)
    await settle()
    assert.deepEqual([drawn.length, count()], [2, 1])
    release()
    await settle()
    assert.equal(count(), 2)
    hide()
  })

  it("stops at once, and ignores what an earlier connection still says", async () => {
    const { connection, program } = await open()
    program.say({ t: "ready", width: 800, height: 600 })
    connection.stop()
    assert.deepEqual(program.sent.at(-1), { t: "stop" })
    program.say({ t: "ready", width: 800, height: 600 })
    program.end(CLOSED.stopped)
    assert.deepEqual(
      [connection.state.phase, connection.state.ended],
      ["closed", null]
    )
  })
})

describe("keys, wheels and clicks", () => {
  const press = (key: string, more = {}) =>
    readKey({
      key,
      code: "",
      keyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0,
      repeat: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      ...more,
    })

  it("gives the site what is typed, and leaves the browser its own shortcuts", () => {
    for (const key of ["a", "Enter", "Tab", "Escape", "ArrowDown", "é"])
      assert.ok(typeof press(key) === "object" && press(key), key)
    for (const [key, more] of [
      ["F5", {}],
      ["t", { ctrlKey: true }],
      ["w", { metaKey: true }],
      ["v", { ctrlKey: true }],
      ["Tab", { ctrlKey: true }],
      ["Process", {}],
      ["n", { keyCode: 229 }],
      ["Dead", {}],
    ] as const)
      assert.equal(press(key, more), null, key)
    assert.deepEqual(press("c", { ctrlKey: true }), { t: "copy", cut: false })
    assert.deepEqual(press("X", { metaKey: true }), { t: "copy", cut: true })
    assert.equal(press("Escape", { shiftKey: true }), "leave")
    const all = press("a", { ctrlKey: true, shiftKey: true })
    assert.equal(
      all && typeof all === "object" && all.t === "key" && all.modifiers,
      10
    )
    // Ctrl and Alt together write characters on some keyboards.
    assert.ok(press("@", { ctrlKey: true, altKey: true }))
  })

  it("counts wheels in pixels, and clicks that belong together", () => {
    assert.deepEqual(wheelPixels({ deltaX: 0, deltaY: 3, deltaMode: 1 }, 600), {
      dx: 0,
      dy: 96,
    })
    assert.deepEqual(wheelPixels({ deltaX: 0, deltaY: 1, deltaMode: 2 }, 600), {
      dx: 0,
      dy: 600,
    })
    const count = createClickCounter()
    assert.deepEqual(
      [
        count(0, 5, 5, 0),
        count(200, 6, 5, 0),
        count(400, 6, 5, 0),
        count(600, 6, 5, 0),
        count(700, 90, 5, 0),
        count(1_300, 90, 5, 0),
        count(1_400, 90, 5, 2),
      ],
      [1, 2, 3, 1, 1, 1, 1]
    )
  })
})
