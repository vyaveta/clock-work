/**
 * The Code node's settings, shared by its dialog, the canvas and the runner. See documentation/CODE_NODE.md.
 */

import { nameProblem, parseName } from "@/features/executions/components/modify/config"

export const MAX_CODE_CHARS = 20_000
/** The made-up data typed for a test run. */
export const MAX_TEST_DATA_CHARS = 500_000
export const DEFAULT_CODE_VARIABLE = "code"

export type CodeData = {
    /** The body of a function that receives `input` and returns the result. */
    code: string
    /** The name later steps use for the result. */
    variableName: string
    /** Keep the code in public copies of the workflow. Off by default: code may hold keys or private data. */
    shareCode: boolean
    /** Set on a copy of someone else's workflow whose code they did not share (explore/server/public-data.ts). */
    hidden?: boolean
}

export function toCodeData(raw: unknown): CodeData {
    const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {}
    return {
        code: typeof data.code === "string" ? data.code : "",
        variableName: typeof data.variableName === "string" && data.variableName.trim() ? data.variableName.trim() : DEFAULT_CODE_VARIABLE,
        shareCode: data.shareCode === true,
        hidden: data.hidden === true,
    }
}

const WORD = /^[A-Za-z_$][\w$]*$/

export function variableProblem(name: string): string | undefined {
    if (!WORD.test(name)) return "Use letters, numbers and underscores, starting with a letter."
    return nameProblem(name)
}

/** Why the node can't run, or undefined when it can. */
export function codeProblem(data: CodeData): string | undefined {
    if (!data.code.trim()) return "Write the code to run."
    if (data.code.length > MAX_CODE_CHARS) return `The code is too long (the limit is ${MAX_CODE_CHARS.toLocaleString("en-US")} characters).`
    return variableProblem(data.variableName)
}

/**
 * Whether the code is certain to return nothing, which always fails the step: there is no `return` outside comment
 * lines. It only warns, before a run. A `return` elsewhere (inside a callback, say) is for the run to judge.
 */
export function neverReturns(code: string): boolean {
    const written = code.replace(/^\s*\/\*[\s\S]*?\*\//gm, "").replace(/^\s*\/\/.*$/gm, "")
    return Boolean(code.trim()) && !/\breturn\b/.test(written)
}

export const codeErrorText = (error: { message: string; line?: number }) =>
    error.line ? `line ${error.line}: ${error.message}` : error.message

/** A variable as the code reads it: `item.[First name]` is `input.item["First name"]`. */
export function jsPath(path: string): string {
    return (parseName(path) ?? []).reduce((code, part) => {
        if (WORD.test(part)) return `${code}.${part}`
        return /^\d+$/.test(part) ? `${code}[${part}]` : `${code}[${JSON.stringify(part)}]`
    }, "input")
}

/** Made-up data in the shape of the variables that reach the node, to try code on. */
export function sampleInput(paths: string[]): Record<string, unknown> {
    const sample: Record<string, unknown> = {}
    for (const path of paths) {
        const parts = parseName(path)
        if (!parts || parts.some((part) => part === "__proto__" || part === "constructor" || part === "prototype")) continue
        let at = sample as Record<string, unknown>
        parts.forEach((part, index) => {
            const last = index === parts.length - 1
            const current = Object.hasOwn(at, part) ? at[part] : undefined
            if (last) {
                if (current === undefined) at[part] = `sample ${part}`
                return
            }
            if (!current || typeof current !== "object") at[part] = /^\d+$/.test(parts[index + 1]) ? [] : {}
            at = at[part] as Record<string, unknown>
        })
    }
    return sample
}
