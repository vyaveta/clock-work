/**
 * The program that people run on their own computer, so that the job boards which need a browser are searched there.
 * `help` below says what it can do. While developing, `npm run computer` starts it from here.
 * See documentation/MY_COMPUTER.md.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { hostname } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { startCommand, type Latest } from "@/features/computers/command";
import type { LinkAnswer } from "@/features/computers/protocol";
import { createCall, readAddress, reasonOf, Refused } from "./app";
import { createBrowserPool, type BrowserPool } from "./browser";
import { log as writeLog, say, silent } from "./log";
import { serve } from "./serve";
import { createSettings } from "./settings";
import { createTasks } from "./tasks";

/** Filled in when the program is packed (build.mjs). */
const version = process.env.CLOCK_WORK_COMPUTER_VERSION ?? "source";
const packed = version !== "source";

const help = `Clock Work on your own computer

  connect <code> --app <address>   connects this computer to your account, and starts
  (nothing)                        starts again
  disconnect                       disconnects this computer, and forgets your account

  --app <address>   which Clock Work, when this computer is connected to more than one
  --verbose         shows everything it does
  --help            shows this
`;

const whereToConnect = "In Clock Work, open Settings, then Your computers, and press Connect my computer.";

const settings = createSettings();

/** Which Clock Work this is about. */
function chooseApp(typed: string | undefined) {
  if (typed) return readAddress(typed);
  const known = settings.apps();
  if (known.length === 1) return known[0];
  throw new Error(known.length
    ? `This computer is connected to more than one Clock Work. Say which one with --app:\n${known.map((app) => `  --app ${app}`).join("\n")}`
    : `This computer is not connected yet. ${whereToConnect}`);
}

async function connect(app: string, code: string) {
  const old = settings.keyOf(app);
  const { key, account } = await createCall(app)<LinkAnswer>("link", {
    code,
    name: hostname().slice(0, 60) || "My computer",
    platform: process.platform,
    version,
  });
  settings.remember(app, key);
  // Connected before: the old connection would stay in the list as a computer that is always off.
  if (old) await createCall(app, old)("unlink", {}).catch(() => undefined);
  say(`This computer is now connected to the Clock Work account of ${account}.`);
}

async function askForCode() {
  if (!process.stdin.isTTY) throw new Error(`This computer is not connected yet. ${whereToConnect}`);
  console.log(`This computer is not connected yet. ${whereToConnect}`);
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await prompt.question("Then type or paste the code here: ")).trim();
  } finally {
    prompt.close();
  }
}

/** Starts the browser once, so a missing one is noticed now and not at the first search. */
async function prepareBrowser(pool: BrowserPool) {
  const missing = (error: unknown) => error instanceof Error && /Executable doesn't exist/i.test(String(error.cause));
  try {
    return await pool.check();
  } catch (error) {
    if (!missing(error)) throw error;
  }
  say("Downloading Chromium, the browser it searches with. This is about 320 MB, and only the first time.");
  const cli = join(dirname(createRequire(import.meta.url).resolve("playwright-core/package.json")), "cli.js");
  const code = await new Promise<number | null>((resolve, reject) => {
    spawn(process.execPath, [cli, "install", "chromium", "--no-shell"], { stdio: "inherit" }).on("error", reject).on("exit", resolve);
  });
  if (code !== 0) throw new Error("Chromium could not be downloaded. Check your internet connection and start this again.");
  return pool.check();
}

/** Says so when the app has a newer version of this program. */
async function lookForUpdate(app: string) {
  const latest = await fetch(new URL("/computer/latest.json", app), { signal: AbortSignal.timeout(15_000) })
    .then((response) => response.ok ? response.json() as Promise<Latest> : null)
    .catch(() => null);
  if (!latest?.version || latest.version === version) return;
  const command = startCommand({ app, version: latest.version, windows: process.platform === "win32" });
  say(`There is a newer version of this program. Stop this one with Ctrl+C, then run:\n\n  ${command}\n`);
}

async function start(app: string, verbose: boolean) {
  const key = settings.keyOf(app)!;
  const log = verbose ? writeLog : silent;
  const pool = createBrowserPool({ log });
  let stopped = false;
  try {
    await prepareBrowser(pool);
    // A search that is cut short still has something to say, which would only confuse after "Stopped".
    const perform = createTasks(pool, { say: (text) => { if (!stopped) say(text); }, log });
    const program = serve({ call: createCall(app, key), perform, version, say, log });
    let asked = 0;
    process.on("SIGINT", () => {
      asked += 1;
      if (asked === 1 && program.working()) say("Finishing what it is doing. Press Ctrl+C again to stop right away.");
      void program.stop({ now: asked > 1 });
    });
    // The window is being closed, or the system is shutting down: there is no time to finish anything.
    for (const signal of ["SIGTERM", "SIGHUP"] as const) process.on(signal, () => void program.stop({ now: true }));

    say(`Ready. Your job searches from ${app} now run on this computer.`);
    say("Leave this window open. To stop, press Ctrl+C.");
    if (packed) {
      void lookForUpdate(app);
      setInterval(() => void lookForUpdate(app), 24 * 60 * 60_000).unref();
    }
    await program.over;
    stopped = true;
    // Says it can be closed, because after Ctrl+C Windows leaves a question about a "batch job" there, from npx.cmd.
    say("Stopped. Until you start it again, those job boards are not searched. You can close this window.");
  } catch (error) {
    if (error instanceof Refused && error.status === 401) settings.forget(app);
    throw error;
  } finally {
    await pool.close();
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { app: { type: "string" }, verbose: { type: "boolean" }, help: { type: "boolean", short: "h" } },
  });
  const [command, code] = positionals;
  if (values.help) return console.log(help);
  if (command && command !== "connect" && command !== "disconnect") throw new Error(`There is no "${command}".\n\n${help}`);

  const app = chooseApp(values.app);
  if (command === "disconnect") {
    const key = settings.keyOf(app);
    if (!key) throw new Error("This computer is not connected.");
    await createCall(app, key)("unlink", {}).catch((error) => {
      if (!(error instanceof Refused)) throw error;
    });
    settings.forget(app);
    return say("This computer is disconnected.");
  }
  if (command === "connect" || !settings.keyOf(app)) await connect(app, code ?? await askForCode());
  await start(app, values.verbose ?? false);
}

/** Ends by itself once nothing is open any more, and after a moment in any case. */
function leave(code: number) {
  process.exitCode = code;
  setTimeout(() => process.exit(), 1_000).unref();
}

main().then(() => leave(0), (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\n${message === "fetch failed" ? `Can't reach Clock Work (${reasonOf(error)}).` : message}`);
  if (error instanceof Refused && error.status === 401) console.error(`To use it again: ${whereToConnect}`);
  leave(1);
});
