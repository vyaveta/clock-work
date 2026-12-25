/**
 * The commands that start the program on someone's computer. Settings shows them, and the program itself does too when
 * there is a newer version. Pure.
 */

/** public/computer/latest.json, which `npm run computer:build` makes. */
export type Latest = {
  /** Made from what is in the program, so it changes when the program does. */
  version: string
}

type Target = {
  /** The address of the app, without a slash at the end. */
  app: string
  version: string
  windows: boolean
}

/**
 * npx downloads the program and starts it. It keeps what it downloaded by address, so the version is in there: a new
 * one is downloaded once, and after that nothing is until the next.
 *
 * `npx.cmd`, because PowerShell as Windows comes refuses to run plain `npx`. `--allow-remote`, because npm 12 only
 * installs from a web address when told to. `--loglevel` keeps npm's own notices out of the window.
 */
const run = ({ app, version, windows }: Target) =>
  `${windows ? "npx.cmd" : "npx"} --yes --loglevel=error --allow-remote=root ${app}/computer/${version}.tgz`

export const connectCommand = (target: Target, code: string) =>
  `${run(target)} connect ${code} --app ${target.app}`

export const startCommand = (target: Target) =>
  `${run(target)} --app ${target.app}`
