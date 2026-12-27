/**
 * Lets the Browser page of Clock Work, in a browser on this same computer, show and control the live browser. It only
 * listens on this computer (127.0.0.1), and asks two things of whoever connects:
 *
 *  - The page has to be on the address of the app that this computer is connected to. Browsers say so by themselves,
 *    and no other site can claim it.
 *  - It has to bring a ticket, which the app only gives to someone who is signed in. The program asks the app whether
 *    it is from the account this computer belongs to. A ticket is good for a minute, and works once.
 *
 * So neither another website nor another account can look, and Clock Work can't open the browser by itself: it takes
 * someone at this computer who opens the page. See documentation/PIKA_BROWSER.md.
 */
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import { CLOSED, LIVE_PROTOCOL, livePorts, TICKET_MS, viewerMessage, type ProgramMessage } from "@/features/live-browser/protocol";
import type { Log } from "../log";
import { openLiveBrowser, type LiveBrowser, type LiveBrowserOptions } from "./browser";
import { startGuard, type Guard } from "./guard";

export type LiveOptions = {
  /** The address of the app, as in settings.ts. */
  app: string;
  /** Asks the app whether a ticket is from this computer's own account. Throws with the reason when it isn't. */
  verify: (ticket: string) => Promise<unknown>;
  say: (text: string) => void;
  log: Log;
  ports?: number[];
  /** How long the browser stays when the page is gone, in case it was only reloaded. */
  lingerMs?: number;
  guard?: () => Promise<Guard>;
  browser?: Pick<LiveBrowserOptions, "launch" | "idleMs">;
};

/** A close reason has room for 123 bytes. */
const reason = (text: string) => {
  let short = text;
  while (Buffer.byteLength(short) > 120) short = short.slice(0, -1);
  return short;
};

export async function startLive({ app, verify, say, log, ports = livePorts(app), lingerMs = 60_000, guard: makeGuard = startGuard, browser: options }: LiveOptions) {
  let guard: Guard | undefined;
  let browser: LiveBrowser | undefined;
  let viewer: WebSocket | undefined;
  let linger: NodeJS.Timeout | undefined;
  /** Opening and closing, one after another. */
  let turn: Promise<unknown> = Promise.resolve();
  const inTurn = (work: () => Promise<void>) => {
    turn = turn.then(work).catch((error) => log("live.turn", { error }));
    return turn;
  };
  const used = new Map<string, number>();

  const send = (to: WebSocket | undefined, data: string | Buffer) => {
    if (to?.readyState !== WebSocket.OPEN) return false;
    to.send(data);
    return true;
  };
  const tell = (message: ProgramMessage) => void send(viewer, JSON.stringify(message));

  function leave(code: number, why: string) {
    const last = viewer;
    viewer = undefined;
    last?.close(code, reason(why));
  }

  async function closeBrowser(what: string) {
    clearTimeout(linger);
    const last = browser;
    browser = undefined;
    if (!last) return;
    await last.close();
    say(what);
  }

  async function enter(socket: WebSocket, hello: LiveBrowserOptions["hello"]) {
    if (socket.readyState !== WebSocket.OPEN) return;
    clearTimeout(linger);
    if (viewer && viewer !== socket) leave(CLOSED.replaced, "It was opened in another tab or window.");
    viewer = socket;
    if (!browser) {
      try {
        guard ??= await makeGuard();
        const opened = await openLiveBrowser({
          ...options, hello, guard, tell, log,
          picture: (jpeg) => send(viewer, jpeg),
          ended: (code, why) => {
            if (browser !== opened) return;
            browser = undefined;
            leave(code, why);
            say(`The live browser was closed. ${why}`);
          },
        });
        browser = opened;
        say("Opened the live browser for the Browser page of Clock Work, on this computer.");
      } catch (error) {
        log("live.open", { error });
        return leave(CLOSED.failed, "The browser could not start. Look at the program's window on your computer.");
      }
    }
    // The page was closed while the browser was starting.
    if (viewer !== socket) return wait();
    browser.welcome(hello);
  }

  /** Nobody is looking: the browser stays for a moment, and is then closed. */
  function wait() {
    clearTimeout(linger);
    if (viewer) return;
    browser?.handle({ t: "watching", on: false });
    linger = setTimeout(() => void inTurn(async () => {
      if (!viewer) await closeBrowser("Closed the live browser, as nobody was looking at it.");
    }), lingerMs);
  }

  async function admit(socket: WebSocket, ticket: string) {
    let allowed = false;
    /** What arrives while the app is asked. */
    const early: string[] = [];
    const hear = (raw: string) => {
      let read;
      try {
        read = viewerMessage.safeParse(JSON.parse(raw));
      } catch {
        return;
      }
      if (!read.success) return log("live.unread", { error: read.error });
      const message = read.data;
      if (message.t === "hello") return void inTurn(() => enter(socket, message));
      if (socket !== viewer) return;
      if (message.t !== "stop") return browser?.handle(message);
      leave(CLOSED.stopped, "The browser was closed.");
      void inTurn(() => closeBrowser("Closed the live browser. Nothing of it is kept."));
    };
    socket.on("message", (data, binary) => {
      if (binary) return;
      if (allowed) hear(String(data));
      else if (early.length < 20) early.push(String(data));
    });
    socket.on("error", () => socket.terminate());
    socket.on("close", () => {
      if (socket !== viewer) return;
      viewer = undefined;
      wait();
    });

    const now = Date.now();
    for (const [old, until] of used) if (until < now) used.delete(old);
    if (used.has(ticket)) return socket.close(CLOSED.refused, "This was opened before. Try again.");
    used.set(ticket, now + 2 * TICKET_MS);
    try {
      await verify(ticket);
    } catch (error) {
      log("live.refused", { error });
      return socket.close(CLOSED.refused, reason(error instanceof Error ? error.message : "It could not be checked."));
    }
    allowed = true;
    early.forEach(hear);
  }

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 256_000, handleProtocols: () => LIVE_PROTOCOL });
  const server = createServer((_request, response) => void response.writeHead(404).end());
  server.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const { host, origin } = request.headers;
    const [protocol, ticket] = (request.headers["sec-websocket-protocol"] ?? "").split(",").map((part) => part.trim());
    const mine = host === `127.0.0.1:${(server.address() as AddressInfo | null)?.port}` && origin === app && request.url === "/live";
    socket.on("error", () => socket.destroy());
    if (!mine || protocol !== LIVE_PROTOCOL || !ticket || ticket.length > 1_000) {
      log("live.turned-away", { host, origin });
      return socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    }
    sockets.handleUpgrade(request, socket, head, (opened) => void admit(opened, ticket));
  });

  let port = 0;
  for (const wanted of ports) {
    port = await new Promise<number>((resolve) => {
      server.once("error", () => resolve(0));
      server.listen(wanted, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
    });
    server.removeAllListeners("error");
    if (port) break;
  }
  server.on("error", (error) => log("live.server", { error }));
  if (port) log("live.ready", { port });

  return {
    /** Where it listens. 0: every port it may use is taken. */
    port,
    isOpen: () => !!browser,
    async close() {
      leave(CLOSED.stopped, "The program on your computer was stopped.");
      if (port) server.close();
      for (const socket of sockets.clients) socket.terminate();
      await inTurn(() => closeBrowser("Closed the live browser."));
      guard?.close();
    },
  };
}
export type Live = Awaited<ReturnType<typeof startLive>>;
