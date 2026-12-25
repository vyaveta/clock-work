/**
 * Keeps this computer available to Clock Work: asks for work, does it, and hands in what came of it.
 *
 * The computer always asks; nothing connects to it from outside. So that work still starts at once, it listens on an
 * open connection for "there is something to do", and then asks. That connection holds no work and can fail without
 * harm: the program also asks by itself, every few minutes while messages arrive and every 45 seconds while not.
 */
import { randomUUID } from "node:crypto";
import { MAX_RESULT_BYTES, ROOM, TASK_LIMIT_MS, type NextAnswer, type SocketAnswer } from "@/features/computers/protocol";
import { reasonOf, Refused, type Call } from "./app";
import type { Log } from "./log";
import type { Outcome } from "./tasks";

const defaults = {
  /** How long to wait for the message that shows the connection works. */
  echoMs: 15_000,
  /** The first wait after something failed. It doubles each time, up to `maxRetryMs`. */
  retryMs: 2_000,
  maxRetryMs: 5 * 60_000,
  /** Between two looks at the clock, which show whether the computer slept. */
  tickMs: 10_000,
  /** After this long nobody waits for a task any more, so its place is free again. */
  taskMs: TASK_LIMIT_MS,
};

type Task = NextAnswer["tasks"][number];

export type ServeOptions = {
  call: Call;
  perform: (task: Task) => Promise<Outcome>;
  version: string;
  say: (text: string) => void;
  log: Log;
  openSocket?: (url: string) => WebSocket;
  times?: Partial<typeof defaults>;
};

/** Refusals that end the program: not connected any more, a banned account, started again elsewhere, too old. */
const final = new Set([401, 403, 409, 426]);

export function serve({ call, perform, version, say, log, openSocket = (url) => new WebSocket(url), times }: ServeOptions) {
  const { echoMs, retryMs, maxRetryMs, tickMs, taskMs } = { ...defaults, ...times };
  const backoff = (failures: number) => Math.min(retryMs * 2 ** (failures - 1), maxRetryMs);

  /** This start of the program. When it is started again somewhere, the app tells this one to stop. */
  const session = randomUUID();
  const working = new Map<string, Promise<void>>();
  const over = Promise.withResolvers<void>();
  let ended = false;
  let stopping = false;

  let started = true;
  let asking: Promise<void> | undefined;
  let again = false;
  let echo = false;
  /** More may be in line than there was room for. */
  let more = false;
  let failures = 0;
  let checkTimer: NodeJS.Timeout | undefined;

  let socket: WebSocket | undefined;
  /** A message came through the connection, so the app can count on it. */
  let live = false;
  let lineFailures = 0;
  let echoTimer: NodeJS.Timeout | undefined;
  let lineTimer: NodeJS.Timeout | undefined;

  function end(why?: Error) {
    if (ended) return;
    ended = true;
    for (const timer of [checkTimer, echoTimer, lineTimer]) clearTimeout(timer);
    clearInterval(clock);
    socket?.close();
    if (why) over.reject(why);
    else over.resolve();
  }

  /** One request at a time: what an answer still on its way hands out would look lost to the next one. */
  function ask() {
    again = true;
    asking ??= (async () => {
      while (again && !ended) {
        again = false;
        await askOnce();
      }
      asking = undefined;
    })();
  }

  async function askOnce() {
    clearTimeout(checkTimer);
    const room = stopping ? 0 : ROOM - working.size;
    const withEcho = echo;
    echo = false;
    let waitMs: number;
    try {
      const answer = await call<NextAnswer>("next", { session, started, working: [...working.keys()], room, live, echo: withEcho, version });
      if (failures > 1) say("Connected again.");
      failures = 0;
      started = false;
      more = answer.tasks.length >= room;
      answer.tasks.forEach(begin);
      waitMs = answer.againInMs;
    } catch (error) {
      if (error instanceof Refused && final.has(error.status)) return end(error);
      failures += 1;
      log("ask.failed", { error, failures });
      if (failures === 2) say(`Can't reach Clock Work (${reasonOf(error)}). Trying again until it works.`);
      waitMs = backoff(failures);
    }
    if (!ended) checkTimer = setTimeout(check, waitMs);
  }

  /** The regular check. It also finds out whether messages still arrive. */
  function check() {
    if (socket?.readyState === WebSocket.OPEN) {
      // Still waiting for the message before: that one's time goes on.
      if (!echoTimer) expect(socket);
      echo = true;
    }
    ask();
  }

  function begin(task: Task) {
    // One that arrives while the program is closing is put back in line when it says goodbye.
    if (stopping || working.has(task.id)) return;
    let limit: NodeJS.Timeout | undefined;
    const late = new Promise<Outcome>((resolve) => {
      limit = setTimeout(() => resolve({ error: "it took too long" }), taskMs).unref();
    });
    working.set(task.id, Promise.race([perform(task), late]).then((outcome) => handIn(task.id, outcome)).finally(() => {
      clearTimeout(limit);
      working.delete(task.id);
      if (more && !stopping && !ended) ask();
    }));
  }

  async function handIn(id: string, outcome: Outcome) {
    let body: { id: string } & Outcome = { id, ...outcome };
    if (Buffer.byteLength(JSON.stringify(body)) > MAX_RESULT_BYTES) body = { id, error: "it found more than can be sent" };
    for (let attempt = 1; !ended && attempt <= 10; attempt += 1) {
      try {
        await call("finish", body);
        return;
      } catch (error) {
        log("finish.failed", { id, error, attempt });
        if (error instanceof Refused) {
          if (final.has(error.status)) return end(error);
          // The run doesn't wait for it any more.
          if (error.status === 410 || "error" in body) return;
          body = { id, error: "what your computer found could not be read" };
          continue;
        }
        await new Promise((resolve) => setTimeout(resolve, backoff(attempt)));
      }
    }
  }

  /** Listens for messages. */
  async function listen() {
    try {
      const { url } = await call<SocketAnswer>("socket", {});
      if (ended) return;
      // No room for another listener just now.
      if (!url) return listenLater(maxRetryMs);
      const opened = openSocket(url);
      socket = opened;
      expect(opened);
      opened.addEventListener("open", () => {
        if (opened !== socket) return;
        expect(opened);
        // Asks for a message, and also for work: whatever was said before now went unheard.
        echo = true;
        ask();
      });
      opened.addEventListener("message", (event) => hear(event.data));
      opened.addEventListener("close", () => lose(opened));
      opened.addEventListener("error", () => lose(opened));
    } catch (error) {
      if (error instanceof Refused && final.has(error.status)) return end(error);
      log("line.failed", { error });
      listenLater();
    }
  }

  function listenLater(waitMs?: number) {
    if (ended) return;
    lineFailures += 1;
    clearTimeout(lineTimer);
    lineTimer = setTimeout(listen, waitMs ?? backoff(lineFailures));
  }

  /** Unless a message comes in time, the connection is given up on, however open it looks. */
  function expect(current: WebSocket) {
    clearTimeout(echoTimer);
    echoTimer = setTimeout(() => lose(current), echoMs);
  }

  function stopExpecting() {
    clearTimeout(echoTimer);
    echoTimer = undefined;
  }

  function hear(data: unknown) {
    let reason: unknown;
    try {
      reason = (JSON.parse(String(data)) as { data?: { reason?: unknown } }).data?.reason;
    } catch {
      return;
    }
    if (reason === "task" || reason === "check") return ask();
    if (reason !== "echo") return;
    stopExpecting();
    lineFailures = 0;
    if (live) return;
    log("line.live");
    live = true;
    // The app counts on messages, and expects fewer checks, once it was told.
    ask();
  }

  function lose(lost: WebSocket) {
    if (lost !== socket || ended) return;
    log("line.lost");
    stopExpecting();
    socket = undefined;
    lost.close();
    // Tells the app that messages don't arrive, so that it doesn't count on them.
    if (live) {
      live = false;
      ask();
    }
    listenLater();
  }

  // After a sleep the connection is dead, even while it still looks open.
  let seen = Date.now();
  const clock = setInterval(() => {
    const now = Date.now();
    if (now - seen > tickMs * 4) {
      log("awake", { asleepMs: now - seen });
      if (socket) lose(socket);
      ask();
    }
    seen = now;
  }, tickMs);

  ask();
  void listen();

  return {
    /** Settles when the program is over; with an error when Clock Work ended it. */
    over: over.promise,
    working: () => working.size,
    /** Says goodbye. What it is working on is finished first, unless `now`: then it goes back in line. */
    async stop({ now = false } = {}) {
      stopping = true;
      if (!now) await Promise.all(working.values());
      // What an answer still on its way hands out has to go back in line too.
      await Promise.race([asking, new Promise((resolve) => setTimeout(resolve, 3_000).unref())]);
      if (ended) return;
      await call("stop", { session }).catch((error) => log("stop.failed", { error }));
      end();
    },
  };
}
