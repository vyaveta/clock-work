/**
 * Packs the program that people run on their own computer (main.ts), so that npx can install it from the app itself:
 *
 *   public/computer/program.tgz   the program, given out as /computer/<version>.tgz (next.config.ts)
 *   public/computer/latest.json   its version, made from what is in it
 *
 * `npm run build` does this first. See documentation/MY_COMPUTER.md.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const project = dirname(dirname(fileURLToPath(import.meta.url)));
const target = join(project, "public", "computer");
const playwright = JSON.parse(readFileSync(join(project, "node_modules/playwright-core/package.json"), "utf8")).version;
const versionMark = "__CLOCK_WORK_COMPUTER_VERSION__";

const { outputFiles: [bundle] } = await build({
  absWorkingDir: project,
  entryPoints: ["worker/main.ts"],
  bundle: true,
  write: false,
  platform: "node",
  target: "node22",
  format: "esm",
  tsconfig: "tsconfig.json",
  // Installed next to it: it has files of its own that can't be bundled.
  external: ["playwright-core"],
  define: { "process.env.CLOCK_WORK_COMPUTER_VERSION": JSON.stringify(versionMark) },
  // Some packages in it still use `require`.
  banner: { js: 'import { createRequire as __createRequire } from "node:module";\nconst require = __createRequire(import.meta.url);' },
  // Not made smaller, so that anyone can read what runs on their computer.
  legalComments: "inline",
  logLevel: "warning",
});

const start = `#!/usr/bin/env node
// Checked before the program is loaded, which an older Node.js can't even read.
if (Number(process.versions.node.split(".")[0]) < 22) {
  console.error("Clock Work needs Node.js 22 or newer, and this computer has " + process.versions.node + ". Get the current one from https://nodejs.org and try again.");
  process.exit(1);
}
await import("./main.mjs");
`;
const about = {
  name: "clock-work-computer",
  version: "1.0.0",
  description: "Runs your own Clock Work job searches on your own computer.",
  private: true,
  type: "module",
  bin: { "clock-work-computer": "start.mjs" },
  files: ["start.mjs", "main.mjs"],
  engines: { node: ">=22" },
  dependencies: { "playwright-core": playwright },
};

const version = createHash("sha256").update(JSON.stringify([bundle.text, start, about])).digest("hex").slice(0, 10);

const folder = mkdtempSync(join(tmpdir(), "clock-work-computer-"));
try {
  writeFileSync(join(folder, "package.json"), JSON.stringify(about, null, 2));
  writeFileSync(join(folder, "start.mjs"), start);
  writeFileSync(join(folder, "main.mjs"), bundle.text.replaceAll(versionMark, version));
  // The npm that runs this script, or else the one on the PATH, which Windows only finds through a shell.
  const npm = process.env.npm_execpath?.endsWith(".js") ? [process.execPath, [process.env.npm_execpath], false] : ["npm", [], true];
  execFileSync(npm[0], [...npm[1], "pack", "--ignore-scripts", "--silent"], { cwd: folder, shell: npm[2], stdio: ["ignore", "ignore", "inherit"] });
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  const packed = join(target, "program.tgz");
  copyFileSync(join(folder, `${about.name}-${about.version}.tgz`), packed);
  writeFileSync(join(target, "latest.json"), JSON.stringify({ version }));
  console.log(`Packed the program for people's own computers: version ${version}, ${Math.round(readFileSync(packed).length / 1024)} KB`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
