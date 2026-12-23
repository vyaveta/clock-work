import "server-only";
import path from "node:path";
import { Worker } from "node:worker_threads";

/**
 * Runs a user's JavaScript away from the app: inside the QuickJS engine (WebAssembly), in a worker thread of its
 * own that has no environment variables and is ended after the run. See sandbox-worker.mjs for what the code can
 * reach, and documentation/CODE_NODE.md for the limits and why there are two layers of them.
 */

export const SANDBOX_LIMITS = {
    /** How long the code itself may run. */
    runMs: 2_000,
    /** What the code's own data can take. The worker gives the engine no more memory than that. */
    memoryBytes: 64 * 1024 * 1024,
    /** Deeper than this and the engine reports an error. Much deeper and the engine itself crashes. */
    stackBytes: 256 * 1024,
    /** The data the code is given, as JSON. */
    maxInputChars: 4_000_000,
    /** What the code returns, as JSON. */
    maxResultChars: 1_000_000,
    maxLogLines: 100,
    maxLogChars: 1_000,
} as const;

/** The thread is ended this long after the engine is ready, whatever the code is doing. */
const HARD_STOP_MS = 6_000;
/** Loading the engine takes a fraction of a second. This only catches a server that is not working. */
const STARTUP_MS = 15_000;
/** Runs at the same time in one server instance. Each holds its own engine, so the rest wait their turn. */
const MAX_PARALLEL = 4;

/** Next.js puts its own copy of this file in the bundle. The engine it loads has to stay outside: see next.config.ts. */
const WORKER_FILE = path.join(/* turbopackIgnore: true */ process.cwd(), "features", "executions", "components", "code", "sandbox-worker.mjs");

export type CodeError = { message: string; line?: number };

export type SandboxResult =
    | { ok: true; result: unknown; logs: string[] }
    | { ok: false; error: CodeError; logs: string[] };

let running = 0;
const waiting: (() => void)[] = [];

const takeSlot = () => new Promise<void>((resolve) => {
    if (running < MAX_PARALLEL) {
        running += 1;
        resolve();
    } else {
        waiting.push(resolve);
    }
});

/** Hands the slot straight to whoever waited longest. */
const freeSlot = () => {
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
};

/** A key called __proto__ is dropped: copied around later, it could change what other objects inherit. */
const readResult = (json: string): unknown => JSON.parse(json, (key, value) => (key === "__proto__" ? undefined : value));

type Message =
    | { type: "ready" }
    | { type: "log"; line: string }
    | { type: "done"; ok: true; json: string }
    | { type: "done"; ok: false; error: CodeError };

const inThread = (code: string, input: string) => new Promise<SandboxResult>((resolve, reject) => {
    const logs: string[] = [];
    let ready = false;
    let settled = false;
    let timer: NodeJS.Timeout | undefined;

    const worker = new Worker(WORKER_FILE, {
        workerData: { code, input, limits: SANDBOX_LIMITS },
        env: {},
        execArgv: [],
        resourceLimits: { maxOldGenerationSizeMb: 128, stackSizeMb: 8 },
    });

    const settle = (then: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        void worker.terminate();
        then();
    };
    const finish = (result: SandboxResult) => settle(() => resolve(result));
    const stopped = (message: string) => finish({ ok: false, error: { message }, logs });
    /** The thread died. Before the engine was ready that is our fault, and worth another try; after, it is the code's. */
    const died = (reason: Error) => {
        if (ready) stopped("Your code used too much memory or crashed the engine, and was stopped.");
        else settle(() => reject(reason));
    };

    timer = setTimeout(() => settle(() => reject(new Error("The code engine did not start in time."))), STARTUP_MS);
    worker.on("message", (message: Message) => {
        if (message.type === "ready") {
            ready = true;
            clearTimeout(timer);
            timer = setTimeout(
                () => stopped(`Your code ran for more than ${SANDBOX_LIMITS.runMs / 1000} seconds and was stopped. Look for a loop that never ends.`),
                HARD_STOP_MS,
            );
        } else if (message.type === "log") {
            logs.push(message.line);
        } else if (message.ok) {
            // Nothing may be thrown from this listener: it would take the whole server process down.
            try {
                finish({ ok: true, result: readResult(message.json), logs });
            } catch {
                stopped("The result of your code could not be read.");
            }
        } else {
            finish({ ok: false, error: message.error, logs });
        }
    });
    worker.on("error", died);
    worker.on("exit", (status) => died(new Error(`The code engine stopped early (${status}).`)));
});

/**
 * Runs `code` as the body of a function that receives `input`, and gives back what it returns. Anything wrong with
 * the code is a result, not a thrown error; a thrown error means the engine could not be started.
 */
export const runUserCode = async (code: string, input: unknown): Promise<SandboxResult> => {
    const json = JSON.stringify(input ?? {});
    if (json.length > SANDBOX_LIMITS.maxInputChars) {
        const size = (json.length / 1_000_000).toFixed(1);
        return { ok: false, error: { message: `The data from the earlier steps is too large for a Code step (${size} MB, the limit is 4). Fetch less, for example a smaller sheet range.` }, logs: [] };
    }

    await takeSlot();
    try {
        return await inThread(code, json);
    } finally {
        freeSlot();
    }
};
