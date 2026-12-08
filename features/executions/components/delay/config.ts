/**
 * Delay node settings, shared by the editor (dialog, canvas label) and the executor.
 * How the node works is written up in DELAY_AND_IF_ELSE_NODES.md at the project root.
 */

export const DELAY_UNITS = [
    { value: "seconds", label: "Seconds", one: "second", many: "seconds", ms: 1_000 },
    { value: "minutes", label: "Minutes", one: "minute", many: "minutes", ms: 60_000 },
    { value: "hours", label: "Hours", one: "hour", many: "hours", ms: 3_600_000 },
    { value: "days", label: "Days", one: "day", many: "days", ms: 86_400_000 },
] as const

export type DelayUnit = (typeof DELAY_UNITS)[number]["value"]

export type DelayData = {
    /** A whole number of `unit`s. */
    amount: number
    unit: DelayUnit
}

/** Inngest can't make a durable wait shorter than one second. */
export const MIN_DELAY_MS = 1_000
/**
 * The longest one Delay may wait. Inngest Cloud ends a run after 30 days in total on the Free
 * plan (90 on Pro), waits included, so 7 days per Delay leaves room for a few in one run.
 */
export const MAX_DELAY_MS = 7 * 86_400_000

/** What a Delay waits before anyone sets it up, so a new node already does something sensible. */
export const DEFAULT_DELAY: DelayData = { amount: 5, unit: "minutes" }

/** Quick picks in the dialog. */
export const DELAY_PRESETS: DelayData[] = [
    { amount: 30, unit: "seconds" },
    { amount: 5, unit: "minutes" },
    { amount: 1, unit: "hours" },
    { amount: 1, unit: "days" },
]

const unitOf = (unit: DelayUnit) => DELAY_UNITS.find((item) => item.value === unit) ?? DELAY_UNITS[1]

/**
 * Reads saved node data. A node that was never set up gets the default; a saved amount is kept
 * as it is, even when it is out of range, so the executor can refuse it instead of guessing.
 */
export function toDelayData(data: unknown): DelayData {
    const saved = (data && typeof data === "object" ? data : {}) as Partial<Record<keyof DelayData, unknown>>
    const unit = DELAY_UNITS.some((item) => item.value === saved.unit) ? saved.unit as DelayUnit : DEFAULT_DELAY.unit
    const amount = typeof saved.amount === "number" && Number.isFinite(saved.amount) ? saved.amount : null
    return amount === null ? DEFAULT_DELAY : { amount, unit }
}

export const delayMs = ({ amount, unit }: DelayData) => amount * unitOf(unit).ms

/** "1 minute", "90 seconds". */
export function describeDelay({ amount, unit }: DelayData) {
    const item = unitOf(unit)
    return `${amount.toLocaleString("en-US")} ${amount === 1 ? item.one : item.many}`
}

/** Why a wait can't be used, or undefined when it can. Shared by the dialog and the executor. */
export function delayProblem({ amount, unit }: DelayData) {
    if (!Number.isInteger(amount) || amount < 1) return "Enter a whole number of 1 or more."
    const ms = delayMs({ amount, unit })
    if (ms < MIN_DELAY_MS) return "Wait at least 1 second."
    if (ms > MAX_DELAY_MS) {
        const most = Math.floor(MAX_DELAY_MS / unitOf(unit).ms)
        return `A Delay can wait up to 7 days (${most.toLocaleString("en-US")} ${unitOf(unit).many}).`
    }
    return undefined
}
