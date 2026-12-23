/**
 * Runs one piece of a user's code, and nothing else, inside QuickJS: a separate JavaScript engine compiled to
 * WebAssembly. The code gets the run's data as `input`, `console`, and the language itself. It is given no
 * network, files, timers, modules or environment variables, and no function of ours except the one that takes a
 * log line.
 *
 * This file runs in its own worker thread, one per run, started by sandbox.ts. The thread is what makes the time
 * limit real: QuickJS can stop a loop written in the code, but not one inside a built-in such as `indexOf`, so
 * sandbox.ts ends the whole thread when that happens. Nothing is cleaned up here, because the thread is thrown away.
 *
 * Plain JavaScript on purpose: Node can start it as it is, with no build step. See documentation/CODE_NODE.md.
 */
import { parentPort, workerData } from "node:worker_threads";
import { newQuickJSWASMModuleFromVariant, newVariant } from "quickjs-emscripten-core";
import variant from "@jitl/quickjs-singlefile-mjs-release-sync";

const { code, input, limits } = workerData;
const FILE = "code.js";
/** Lines the wrapper puts before the user's first line, to give back their own line numbers. */
const WRAPPER_LINES = 1;

/**
 * The memory limit. The engine's own one does not add allocations up when built for WebAssembly, so the real ceiling
 * is the memory it is given here, which cannot grow past `maximum`: what it starts with, plus the code's share.
 */
const PAGE = 64 * 1024;
const START_BYTES = 16 * 1024 * 1024;
const memory = new WebAssembly.Memory({ initial: START_BYTES / PAGE, maximum: (START_BYTES + limits.memoryBytes) / PAGE });
/** Near the ceiling the engine may be unable even to say what went wrong. */
const memoryFull = () => memory.buffer.byteLength >= 0.9 * (START_BYTES + limits.memoryBytes);

/** Runs inside the engine, before the user's code, so it holds on to the real JSON before that code can replace it. */
const PRELUDE = `(function (write, maxLines, maxChars) {
    const json = JSON.stringify;
    const parse = JSON.parse;
    // Bound now, so that replacing String.prototype.slice later does not stop long lines being cut.
    const cut = Function.prototype.call.bind(String.prototype.slice);
    const replacer = (key, value) => {
        if (value instanceof Map) return Object.fromEntries(value);
        if (value instanceof Set) return Array.from(value);
        if (typeof value === "bigint") return value.toString();
        return value;
    };
    const text = (value) => {
        if (typeof value === "string") return value;
        if (value instanceof Error) return value.name + ": " + value.message;
        try {
            const written = json(value, replacer);
            return written === undefined ? String(value) : written;
        } catch (error) {
            return String(value);
        }
    };
    let lines = 0;
    const log = (...values) => {
        if (lines >= maxLines) return;
        lines += 1;
        let line = "";
        for (let i = 0; i < values.length && line.length <= maxChars; i++) line += (i ? " " : "") + text(values[i]);
        write(line.length > maxChars ? cut(line, 0, maxChars) + "…" : line);
    };
    globalThis.console = Object.freeze({ log, info: log, warn: log, error: log, debug: log });
    return { parse: (value) => parse(value), stringify: (value) => json(value, replacer) };
})`;

const NOT_HERE = {
    fetch: "Add an HTTP Request step before this one and read its result from input.",
    XMLHttpRequest: "Add an HTTP Request step before this one and read its result from input.",
    require: "Code steps cannot load packages or files.",
    setTimeout: "Code steps cannot wait. Use a Wait step instead.",
    setInterval: "Code steps cannot wait. Use a Wait step instead.",
    process: "Code steps cannot read the server or its settings.",
    Buffer: "Use ordinary strings and arrays.",
};

const TOO_SLOW = `Your code ran for more than ${limits.runMs / 1000} seconds and was stopped. Look for a loop that never ends.`;

const TOO_BIG = "Your code used too much memory. Work on less data at a time, or build smaller lists.";

const clip = (value, max = 500) => (value.length > max ? `${value.slice(0, max)}…` : value);

/** The line of the user's own code that an engine error points at, when it says. */
const lineOf = (error) => {
    const found = /code\.js:(\d+)/.exec(typeof error?.stack === "string" ? error.stack : "");
    if (!found) return undefined;
    const line = Number(found[1]) - WRAPPER_LINES;
    return Math.min(Math.max(line, 1), code.split("\n").length);
};

/** What to tell the user about something their code threw, or that the engine threw at it. */
const describe = (error, timedOut) => {
    if (timedOut) return { message: TOO_SLOW };
    if (error === null && memoryFull()) return { message: TOO_BIG };
    if (error === null || typeof error !== "object" || typeof error.message !== "string") {
        let thrown;
        try {
            thrown = typeof error === "string" ? error : JSON.stringify(error);
        } catch {
            thrown = String(error);
        }
        return { message: thrown ? clip(`Your code threw: ${thrown}`) : "Your code threw an empty or unreadable value." };
    }

    const { name, message } = error;
    const line = lineOf(error);
    if (message === "out of memory") return { message: TOO_BIG, line };
    if (message === "stack overflow") return { message: "Your code went too deep: a function that keeps calling itself, or data nested thousands of levels.", line };

    const missing = name === "ReferenceError" ? /^'([A-Za-z_$][\w$]*)' is not defined$/.exec(message)?.[1] : undefined;
    if (missing && Object.hasOwn(NOT_HERE, missing)) return { message: `'${missing}' is not available in a Code step. ${NOT_HERE[missing]}`, line };

    let hint = "";
    if (name === "SyntaxError" && /^\s*(import|export)\b/m.test(code)) hint = "Code steps cannot use import or export.";
    else if (name === "SyntaxError" && code.includes("{{")) hint = "In code, write input.name rather than {{name}}.";
    const said = `${name || "Error"}: ${message}`;
    return { message: clip(hint ? `${said.replace(/\.$/, "")}. ${hint}` : said), line };
};

const done = (outcome) => parentPort.postMessage({ type: "done", ...outcome });
const fail = (message, line) => done({ ok: false, error: { message, line } });

const run = (QuickJS) => {
    const runtime = QuickJS.newRuntime();
    // Refuses a single oversized request outright.
    runtime.setMemoryLimit(limits.memoryBytes);
    runtime.setMaxStackSize(limits.stackBytes);
    const context = runtime.newContext();
    /** The value a call gave, or the thrown one as { thrown }. */
    const settle = (result) => (result.error ? { thrown: context.dump(result.error) } : { value: result.value });

    // Counted and cut again out here: whatever the code does inside the engine, no more than this reaches the app.
    let logged = 0;
    const write = context.newFunction("write", (handle) => {
        if (logged >= limits.maxLogLines) return;
        logged += 1;
        const line = context.getString(handle);
        parentPort.postMessage({ type: "log", line: line.length > limits.maxLogChars + 1 ? `${line.slice(0, limits.maxLogChars)}…` : line });
    });
    const helpers = context.unwrapResult(context.callFunction(
        context.unwrapResult(context.evalCode(PRELUDE, "prelude.js")),
        context.undefined,
        write,
        context.newNumber(limits.maxLogLines),
        context.newNumber(limits.maxLogChars),
    ));
    const parse = context.getProp(helpers, "parse");
    const stringify = context.getProp(helpers, "stringify");

    const data = settle(context.callFunction(parse, context.undefined, context.newString(input)));
    if (!data.value) return fail("The data from the earlier steps is too large or too deeply nested for a Code step.");

    // Only from here on is the time the user's own.
    let timedOut = false;
    const deadline = Date.now() + limits.runMs;
    runtime.setInterruptHandler(() => {
        if (Date.now() <= deadline) return false;
        timedOut = true;
        return true;
    });
    const refuse = (thrown) => {
        const { message, line } = describe(thrown, timedOut);
        fail(message, line);
    };

    const compiled = settle(context.evalCode(`(async function (input) {\n${code}\n})`, FILE));
    if ("thrown" in compiled) return refuse(compiled.thrown);
    if (context.typeof(compiled.value) !== "function") return fail("The code has a closing bracket too many.");

    const called = settle(context.callFunction(compiled.value, context.undefined, data.value));
    if ("thrown" in called) return refuse(called.thrown);
    const jobs = runtime.executePendingJobs();
    if (jobs.error) return refuse(context.dump(jobs.error));

    const state = context.getPromiseState(called.value);
    if (state.type === "rejected") return refuse(context.dump(state.error));
    if (state.type === "pending") {
        return timedOut ? fail(TOO_SLOW) : fail("Your code is waiting for something that never happens: a promise that is never resolved.");
    }
    if (context.typeof(state.value) === "undefined") {
        return fail('Your code did not return anything. End it with "return …", for example: return input');
    }

    const written = settle(context.callFunction(stringify, context.undefined, state.value));
    if ("thrown" in written) {
        const { thrown } = written;
        return /circular/i.test(thrown?.message ?? "")
            ? fail("The result refers back to itself, so it cannot be saved. Return plain data.")
            : refuse(thrown);
    }
    if (context.typeof(written.value) !== "string") return fail("Your code returned a function. Return data: an object, a list, text or a number.");
    // Its length first, so an oversized result is never copied out of the engine.
    if (context.getNumber(context.getProp(written.value, "length")) > limits.maxResultChars) {
        return fail("The result is too large (over about 1 MB). Return only what the next steps need.");
    }
    done({ ok: true, json: context.getString(written.value) });
};

const QuickJS = await newQuickJSWASMModuleFromVariant(newVariant(variant, { wasmMemory: memory }));
parentPort.postMessage({ type: "ready" });
try {
    run(QuickJS);
} catch {
    // The engine itself gave up, which running out of memory or deeply nested code or data can cause.
    fail(memoryFull() ? TOO_BIG : "Your code could not be run: the engine failed, usually because calls or data are nested too deeply.");
}
