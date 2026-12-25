/** How the program keeps itself available: run with `npm run test:computers`. Clock Work is stood in for. */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { NextAnswer, NextRequest } from "@/features/computers/protocol";
import { readAddress, Refused, type Call } from "./app";
import { createBrowserPool } from "./browser";
import { serve, type ServeOptions } from "./serve";
import { createTasks } from "./tasks";

type Task = NextAnswer["tasks"][number];
type Finish = { id: string; result?: unknown; error?: string };

const task = (id: string): Task => ({ id, kind: "job-search", input: {} });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, what: string) {
  for (let times = 0; times < 300; times += 1) {
    if (check()) return;
    await wait(10);
  }
  assert.fail(`It never happened: ${what}`);
}

class Line extends EventTarget {
  readyState: number = WebSocket.CONNECTING;
  open() {
    this.readyState = WebSocket.OPEN;
    this.dispatchEvent(new Event("open"));
  }
  tell(reason: string) {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({ kind: "data", data: { reason } }) }));
  }
  drop() {
    this.readyState = WebSocket.CLOSED;
    this.dispatchEvent(new Event("close"));
  }
  close() {
    this.readyState = WebSocket.CLOSED;
  }
}

const running: { stop: (how: { now: boolean }) => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(running.splice(0).map((program) => program.stop({ now: true })));
});

function start(options: Partial<ServeOptions> & {
  /** Whether messages asked for with `echo` arrive. */
  hears?: boolean;
  onNext?: (request: NextRequest) => Promise<void> | void;
  onFinish?: (body: Finish) => Promise<void> | void;
  onSocket?: () => string | null;
  againInMs?: (request: NextRequest) => number;
} = {}) {
  const { hears = true, onNext, onFinish, onSocket, againInMs, ...rest } = options;
  const line: Task[] = [];
  const asked: NextRequest[] = [];
  const finished: Finish[] = [];
  const stopped: unknown[] = [];
  const sockets: Line[] = [];
  const said: string[] = [];
  const performed: string[] = [];
  let atOnce = 0;
  let most = 0;
  const answers: Record<string, (body: never) => Promise<unknown>> = {
    async next(request: NextRequest) {
      asked.push(request);
      atOnce += 1;
      most = Math.max(most, atOnce);
      try {
        await wait(5);
        await onNext?.(request);
        if (request.echo && hears) setTimeout(() => sockets.at(-1)?.tell("echo"), 2);
        return { tasks: line.splice(0, request.room), againInMs: againInMs?.(request) ?? 60_000 };
      } finally {
        atOnce -= 1;
      }
    },
    async socket() {
      return { url: onSocket ? onSocket() : "wss://inngest.example/listen" };
    },
    async finish(body: Finish) {
      await onFinish?.(body);
      finished.push(body);
      return {};
    },
    async stop(body: unknown) {
      stopped.push(body);
      return {};
    },
  };
  const program = serve({
    call: ((action, body) => answers[action](body as never)) as Call,
    perform: async ({ id }) => {
      performed.push(id);
      return { result: `found by ${id}` };
    },
    version: "test",
    say: (text) => said.push(text),
    log: () => undefined,
    openSocket: () => {
      const socket = new Line();
      sockets.push(socket);
      setTimeout(() => socket.open(), 2);
      return socket as unknown as WebSocket;
    },
    ...rest,
    times: { echoMs: 60, retryMs: 10, maxRetryMs: 40, tickMs: 10_000, ...rest.times },
  });
  program.over.catch(() => undefined);
  running.push(program);
  return { program, line, asked, finished, stopped, sockets, said, performed, most: () => most };
}

describe("staying available", () => {
  it("says it is on, finds out that messages arrive, and tells the app so", async () => {
    const { asked, sockets } = start();
    await until(() => asked.some(({ live }) => live), "live");
    assert.deepEqual([asked[0].started, asked[0].live, asked[0].working, asked[0].room], [true, false, [], 2]);
    assert.equal(asked.filter(({ started }) => started).length, 1);
    assert.equal(new Set(asked.map(({ session }) => session)).size, 1);
    assert.equal(sockets.length, 1);
  });

  it("does a task as soon as it is told, and hands in the result", async () => {
    const { asked, line, sockets, finished } = start();
    await until(() => asked.some(({ live }) => live), "live");
    line.push(task("a"));
    sockets[0].tell("task");
    await until(() => finished.length === 1, "finished");
    assert.deepEqual(finished, [{ id: "a", result: "found by a" }]);
  });

  it("asks one thing at a time, says what it works on, and asks again when it was full", async () => {
    const release = Promise.withResolvers<void>();
    const { asked, line, sockets, finished, most } = start({
      perform: async ({ id }) => {
        await release.promise;
        return { result: id };
      },
    });
    line.push(task("a"), task("b"), task("c"));
    await until(() => asked.some(({ working }) => working.length === 2), "two at work");
    for (let times = 0; times < 5; times += 1) sockets[0]?.tell("task");
    await until(() => asked.at(-1)!.room === 0, "full");
    assert.deepEqual([...asked.at(-1)!.working].sort(), ["a", "b"]);
    release.resolve();
    await until(() => finished.length === 3, "all three finished");
    assert.equal(most(), 1);
  });

  it("listens again after the connection is lost, and asks what it missed", async () => {
    const { asked, line, sockets, finished } = start();
    await until(() => asked.some(({ live }) => live), "live");
    // Sent while nobody listened.
    line.push(task("missed"));
    const before = asked.length;
    sockets[0].drop();
    await until(() => sockets.length === 2 && finished.length === 1, "connected again");
    assert.equal(asked[before].live, false);
    await until(() => asked.at(-1)!.live, "live again");
  });

  it("doesn't trust a connection that brings no messages, and asks by itself instead", async () => {
    const { asked, line, sockets, finished } = start({ hears: false, againInMs: () => 30 });
    await until(() => sockets.length >= 2, "tried again");
    line.push(task("a"));
    await until(() => finished.length === 1, "finished without messages");
    assert.ok(asked.every(({ live }) => !live));
  });

  it("gives up on a connection that never opens", async () => {
    const sockets: Line[] = [];
    start({
      // More checks than the connection is given time for: they don't give it more.
      againInMs: () => 20,
      openSocket: () => {
        sockets.push(new Line());
        return sockets.at(-1) as unknown as WebSocket;
      },
    });
    await until(() => sockets.length >= 2, "tried again");
    assert.equal(sockets[0].readyState, WebSocket.CLOSED);
  });

  it("goes on asking when there is no room for another listener", async () => {
    const { asked, sockets } = start({ onSocket: () => null, againInMs: () => 20 });
    await until(() => asked.length >= 4, "asked again");
    assert.equal(sockets.length, 0);
  });

  it("asks and listens again after the computer slept", async () => {
    // The clock jumps, as it does for a program that was frozen meanwhile.
    const { asked, sockets } = start({ times: { tickMs: 20 } });
    await until(() => asked.some(({ live }) => live), "live");
    const before = asked.length;
    const real = Date.now;
    Date.now = () => real() + 60 * 60_000;
    try {
      await until(() => sockets.length === 2, "connected again");
      assert.ok(asked.length > before);
    } finally {
      Date.now = real;
    }
  });

  it("keeps trying while the app can't be reached, and says so once", async () => {
    let down = true;
    const { asked, line, finished, said } = start({
      onNext: () => {
        if (down) throw new Error("fetch failed", { cause: new Error("getaddrinfo ENOTFOUND") });
      },
    });
    line.push(task("a"));
    await until(() => asked.length >= 5, "tried a few times");
    // The app may have missed that this is a new start.
    assert.ok(asked.every(({ started }) => started));
    down = false;
    await until(() => finished.length === 1, "finished");
    assert.deepEqual(said, ["Can't reach Clock Work (getaddrinfo ENOTFOUND). Trying again until it works.", "Connected again."]);
  });
});

describe("handing in", () => {
  it("tries again until the app has the result", async () => {
    let failures = 3;
    const { line, finished, performed, asked, sockets } = start({
      onFinish: () => {
        // Asked meanwhile, it still counts the task as its own, so the app doesn't hand it out again.
        sockets[0]?.tell("check");
        if (failures-- > 0) throw new Error("HTTP 503");
      },
    });
    line.push(task("a"));
    await until(() => finished.length === 1, "handed in");
    assert.deepEqual(performed, ["a"]);
    assert.ok(asked.some(({ working }) => working.includes("a")));
  });

  it("frees the place of a task that never ends", async () => {
    const { line, finished, program } = start({ perform: () => new Promise(() => undefined), times: { taskMs: 40 } });
    line.push(task("a"));
    await until(() => finished.length === 1, "given up on");
    assert.deepEqual(finished, [{ id: "a", error: "it took too long" }]);
    await until(() => program.working() === 0, "its place is free");
  });

  it("drops a result nobody waits for any more", async () => {
    let tries = 0;
    const { line, program } = start({
      onFinish: () => {
        tries += 1;
        throw new Refused("This search isn't waiting for an answer any more.", 410);
      },
    });
    line.push(task("a"));
    await until(() => tries === 1, "tried");
    await until(() => program.working() === 0, "let go");
    assert.equal(tries, 1);
  });

  it("says so when a result can't be read, or is too large", async () => {
    const { line, finished } = start({
      perform: async ({ id }) => ({ result: id === "large" ? "x".repeat(4_100_000) : id }),
      onFinish: ({ id, error }) => {
        if (id === "odd" && !error) throw new Refused("The result could not be read.", 400);
      },
    });
    line.push(task("odd"), task("large"));
    await until(() => finished.length === 2, "both handed in");
    assert.deepEqual(finished.sort((a, b) => a.id.localeCompare(b.id)), [
      { id: "large", error: "it found more than can be sent" },
      { id: "odd", error: "what your computer found could not be read" },
    ]);
  });
});

describe("ending", () => {
  for (const [status, message] of [[401, "not connected"], [403, "banned"], [409, "started again"], [426, "too old"]] as const) {
    it(`stops for good when the app says ${status}: ${message}`, async () => {
      const { program, asked } = start({ onNext: () => { throw new Refused(message, status); } });
      await assert.rejects(program.over, (error: Refused) => error.status === status && error.message === message);
      const before = asked.length;
      await wait(60);
      assert.equal(asked.length, before);
    });
  }

  it("finishes what it is doing before it says goodbye", async () => {
    const release = Promise.withResolvers<void>();
    const { program, line, finished, stopped, asked } = start({
      perform: async ({ id }) => {
        await release.promise;
        return { result: id };
      },
    });
    line.push(task("a"));
    await until(() => program.working() === 1, "at work");
    const stopping = program.stop();
    await wait(30);
    assert.deepEqual(stopped, []);
    release.resolve();
    await stopping;
    await program.over;
    assert.deepEqual(finished, [{ id: "a", result: "a" }]);
    assert.deepEqual(stopped, [{ session: asked[0].session }]);
  });

  it("can stop right away, and hands back what it was doing", async () => {
    const { program, line, finished, stopped } = start({ perform: () => new Promise(() => undefined) });
    line.push(task("a"));
    await until(() => program.working() === 1, "at work");
    await program.stop({ now: true });
    await program.over;
    assert.deepEqual([finished.length, stopped.length], [0, 1]);
  });

  it("doesn't start on a task that arrives while it is closing, and says goodbye after it", async () => {
    const answer = Promise.withResolvers<void>();
    const { program, line, performed, stopped, asked } = start({ onNext: () => answer.promise });
    line.push(task("a"));
    await until(() => asked.length === 1, "asked");
    const stopping = program.stop();
    await wait(30);
    assert.deepEqual(stopped, []);
    answer.resolve();
    await stopping;
    assert.deepEqual([performed, stopped.length], [[], 1]);
  });
});

describe("what it agrees to do", () => {
  const quiet = { say: () => undefined, log: () => undefined };

  it("does nothing but search job boards and read their pages, and opens no browser for the rest", async () => {
    let opened = 0;
    const pool = createBrowserPool({
      launch: async () => {
        opened += 1;
        throw new Error("not in this test");
      },
      log: () => undefined,
    });
    const perform = createTasks(pool, quiet);
    const search = { title: "Developer", location: "", freshness: "week", sources: ["shine"] };
    for (const [kind, input, message] of [
      ["shell", { command: "whoami" }, /too old for this/],
      ["toString", {}, /too old for this/],
      ["job-search", { ...search, sources: ["linkedin"] }, /could not read the task/],
      ["job-search", { ...search, sources: ["https://example.com"] }, /could not read the task/],
      ["job-pages", { urls: ["file:///C:/Windows/win.ini"] }, /could not read the task/],
      ["job-pages", { urls: ["http://localhost:3000"] }, /could not read the task/],
    ] as const) {
      const outcome = await perform({ kind, input });
      assert.ok("error" in outcome, kind);
      assert.match(outcome.error, message);
    }
    // Another site than the job boards: nothing is read, and no browser is needed to say so.
    for (const url of ["https://example.com/jobs/1", "https://192.168.1.1/", "https://shine.com.example.com/1"]) {
      assert.deepEqual(await perform({ kind: "job-pages", input: { urls: [url] } }), { result: { descriptions: {}, limited: [], left: 0 } });
    }
    assert.equal(opened, 0);
    await pool.close();
  });

  it("only talks to an address nobody can listen in on", () => {
    assert.equal(readAddress("clock-work.example.com/settings?x=1"), "https://clock-work.example.com");
    assert.equal(readAddress("http://localhost:3000/"), "http://localhost:3000");
    assert.throws(() => readAddress("http://clock-work.example.com"), /https/);
    assert.throws(() => readAddress("http://localhost.example.com"), /https/);
    assert.throws(() => readAddress("file:///etc/passwd"), /https/);
    assert.throws(() => readAddress("not a web address"), /not a web address/);
  });
});
