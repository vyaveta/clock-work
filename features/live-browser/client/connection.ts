import {
  CLOSED,
  LIVE_PROTOCOL,
  livePorts,
  type Done,
  type PageState,
  type PikaMessage,
  type ProgramMessage,
  type ViewerMessage,
} from "../protocol"

type Said<T extends ProgramMessage["t"]> = Extract<ProgramMessage, { t: T }>

export type LiveState = {
  phase: "closed" | "opening" | "open"
  /** Why it isn't open any more, or could not be opened. */
  ended: null | {
    why: "missing" | "refused" | "replaced" | "lost" | "stopped" | "other"
    text: string
  }
  size: { width: number; height: number }
  page: PageState | null
  pointer: string
  choices: Said<"choices"> | null
  question: Said<"question"> | null
  /** Where Pika's cursor is, once it has done something here. */
  aim: Said<"aim"> | null
}

/** What Pika can ask the program for. The number is put to it here. */
export type Ask = PikaMessage extends infer M
  ? M extends PikaMessage
    ? Omit<M, "id">
    : never
  : never

/** The person does something themselves with these. Looking around isn't: moving the mouse, or scrolling. */
const isOwnUse = (message: ViewerMessage) =>
  /^(go|back|forward|reload|halt|text|choose|stop)$/.test(message.t) ||
  ((message.t === "mouse" || message.t === "key") && message.what === "down")

/** Longer than anything takes. The program answers by itself long before. */
const ANSWER_MS = 60_000

const nothing: LiveState = {
  phase: "closed",
  ended: null,
  size: { width: 1, height: 1 },
  page: null,
  pointer: "default",
  choices: null,
  question: null,
  aim: null,
}

const REASONS: Record<number, NonNullable<LiveState["ended"]>["why"]> = {
  [CLOSED.refused]: "refused",
  [CLOSED.replaced]: "replaced",
  [CLOSED.stopped]: "stopped",
  [CLOSED.idle]: "other",
  [CLOSED.failed]: "other",
}

export type Opening = {
  /** Made by the app, for the person who is signed in. */
  ticket: () => Promise<string>
  hello: Omit<Extract<ViewerMessage, { t: "hello" }>, "t">
  /** What to open first. Without it, whatever is open there already. */
  to?: string
}

/**
 * The page's end of the connection to the program on the same computer. It lives outside React, as pictures come up to
 * sixty times a second: those go to whoever called `show`, and everything else is in `state`.
 */
export class LiveConnection {
  state: LiveState = nothing

  private pen: ((picture: Blob) => Promise<void>) | null = null
  /** The latest one. A site that stands still doesn't send another. */
  private picture: Blob | null = null
  private hears = {
    notice: (text: string) => void text,
    copied: (text: string) => void text,
    used: () => {},
  }
  private asked = new Map<number, (done: Done) => void>()
  private lastId = 0
  private socket: WebSocket | null = null
  /** Goes up with each opening and closing, so that what an earlier one still brings is ignored. */
  private turn = 0
  private drawing: Promise<void> = Promise.resolve()
  private listeners = new Set<() => void>()

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }
  snapshot = () => this.state

  /** Who to tell of a notice, of text that was copied on the site, and that the person uses it. */
  listen(hears: LiveConnection["hears"]) {
    this.hears = hears
  }

  /** Draws pictures with this from now on. The next ones only come once it is done. */
  show(pen: (picture: Blob) => Promise<void>) {
    this.pen = pen
    if (this.picture) void pen(this.picture).catch(() => undefined)
    return () => {
      if (this.pen === pen) this.pen = null
    }
  }

  private set(change: Partial<LiveState>) {
    this.state = { ...this.state, ...change }
    for (const listener of this.listeners) listener()
  }

  send(message: ViewerMessage) {
    if (isOwnUse(message)) this.hears.used()
    this.write(message)
  }
  private write(message: ViewerMessage) {
    if (this.socket?.readyState === WebSocket.OPEN)
      this.socket.send(JSON.stringify(message))
  }

  /** For Pika: asks the program to do something, and waits for what came of it. */
  ask(message: Ask, signal?: AbortSignal): Promise<Done> {
    const id = (this.lastId += 1)
    if (signal?.aborted || this.state.phase !== "open")
      return Promise.resolve({ t: "done", id, problem: "stopped" })
    return new Promise((resolve) => {
      const leave = () => this.write({ t: "leave" })
      const timer = setTimeout(
        () => over({ t: "done", id, problem: "failed" }),
        ANSWER_MS
      )
      const over = (done: Done) => {
        clearTimeout(timer)
        signal?.removeEventListener("abort", leave)
        this.asked.delete(id)
        resolve(done)
      }
      this.asked.set(id, over)
      signal?.addEventListener("abort", leave)
      this.write({ ...message, id } as PikaMessage)
    })
  }

  async open({ ticket, hello, to }: Opening) {
    this.disconnect()
    const turn = this.turn
    this.set({ ...nothing, phase: "opening" })
    const over = (why: NonNullable<LiveState["ended"]>["why"], text = "") => {
      if (turn === this.turn) this.set({ ...nothing, ended: { why, text } })
    }
    let given: string
    try {
      given = await ticket()
    } catch (error) {
      const text = error instanceof Error ? error.message : ""
      return over("other", text || "Clock Work could not be reached.")
    }
    if (turn !== this.turn) return

    // The program has one of these ports. On the others there is nothing, or something that turns this away.
    const socket = await firstOpen(
      livePorts(window.location.origin).map((port) => {
        try {
          return new WebSocket(`ws://127.0.0.1:${port}/live`, [
            LIVE_PROTOCOL,
            given,
          ])
        } catch {
          // Safari doesn't let a secure page connect to this computer.
          return null
        }
      })
    )
    if (turn !== this.turn) return socket?.close()
    if (!socket) return over("missing")

    this.socket = socket
    socket.addEventListener("message", ({ data }) => {
      if (turn !== this.turn) return
      if (data instanceof Blob) return this.draw(data)
      this.hear(JSON.parse(String(data)) as ProgramMessage, to)
    })
    socket.addEventListener("close", ({ code, reason }) => {
      if (turn !== this.turn) return
      this.socket = null
      this.dropAsked()
      over(REASONS[code] ?? "lost", reason)
    })
    this.send({ t: "hello", ...hello })
  }

  private draw(picture: Blob) {
    this.picture = picture
    this.drawing = this.drawing
      .then(() => this.pen?.(picture))
      .catch(() => undefined)
      .then(() => this.send({ t: "drawn" }))
  }

  private hear(message: ProgramMessage, to?: string) {
    switch (message.t) {
      case "ready": {
        const { width, height } = message
        const first = this.state.phase !== "open"
        this.set({ phase: "open", size: { width, height } })
        if (first && to) this.send({ t: "go", to })
        return
      }
      case "page": {
        const { url, title, loading, back, forward } = message
        // What Pika pointed at was on the last page.
        const moved = url !== this.state.page?.url
        return this.set({
          page: { url, title, loading, back, forward },
          ...(moved ? { aim: null } : {}),
        })
      }
      case "notice":
        return this.hears.notice(message.text)
      case "copied":
        return this.hears.copied(message.text)
      case "pointer":
        return this.set({ pointer: message.style })
      case "choices":
        return this.set({ choices: message })
      case "question":
        return this.set({ question: message })
      case "settled":
        return this.set({ choices: null, question: null })
      case "aim":
        return this.set({ aim: message })
      case "done":
        return this.asked.get(message.id)?.(message)
    }
  }

  private dropAsked() {
    for (const [id, over] of this.asked)
      over({ t: "done", id, problem: "stopped" })
  }

  choose(index: number | null) {
    this.set({ choices: null })
    this.send({ t: "choose", index })
  }
  answer(yes: boolean, text: string) {
    this.set({ question: null })
    this.send({ t: "answer", yes, text })
  }

  /** Closes the browser on the computer too, and forgets what was done in it. */
  stop() {
    this.send({ t: "stop" })
    this.disconnect()
    this.set(nothing)
  }

  /** Only leaves. The browser stays open for a minute, in case the person comes back. */
  disconnect() {
    this.turn += 1
    this.picture = null
    this.socket?.close()
    this.socket = null
    this.dropAsked()
    if (this.state.phase !== "closed") this.set(nothing)
  }
}

/** The first of these that opens; the others are closed. Null when none does. */
function firstOpen(sockets: (WebSocket | null)[]) {
  return new Promise<WebSocket | null>((resolve) => {
    let left = sockets.length
    let found: WebSocket | null = null
    const gone = () => {
      left -= 1
      if (!left && !found) resolve(null)
    }
    for (const socket of sockets) {
      if (!socket) {
        gone()
        continue
      }
      socket.addEventListener("open", () => {
        if (found) return socket.close()
        found = socket
        resolve(socket)
      })
      socket.addEventListener("error", gone, { once: true })
    }
  })
}
