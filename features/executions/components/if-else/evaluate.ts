import "server-only";
import Handlebars from "handlebars";
import { NonRetriableError } from "inngest";
import type { WorkflowContext } from "@/features/executions/types";
import { operatorInfo, parseNumber, parseTime, type IfElseCondition, type IfElseData } from "./config";

/**
 * How the If/Else node decides. The rules are also written up for users in
 * documentation/DELAY_AND_IF_ELSE_NODES.md; keep the two in step.
 *
 * 1. Each side of a condition is filled in from the run's data. A field that is exactly one
 *    variable, like {{jobSearch.total}}, keeps the variable's own value (a number stays a
 *    number, a list stays a list). Anything else, like "Hi {{name}}", becomes text.
 * 2. The operator says how to compare:
 *    - text: both sides as text, spaces at either end ignored, letter case too unless turned off.
 *      Lists and objects are compared as their JSON text. "is equal to" compares numbers as
 *      numbers when both sides are plain numbers, so 5 equals 5.0 (but 007 must match exactly).
 *    - number: both sides must read as numbers (10, -2.5, 1,200), else the condition is false.
 *    - date: both sides must read as dates (2026-12-31, an ISO time, a Unix timestamp, or
 *      "now" / "3 days ago" / "in 2 hours"), else the condition is false.
 *    - yes or no: true/yes/on/1/checked or false/no/off/0/unchecked, any case; else false.
 *    - is empty: nothing, blank text, an empty list or an empty object.
 * 3. "all" makes the result True only when every condition holds (AND); "any" when one does (OR).
 * A comparison that can't be made never throws: the condition is false and a note says why,
 * so a run with unexpected data still takes the False branch instead of failing.
 */

/** How one condition came out, as shown in the execution history. */
export type ConditionOutcome = {
    value: string;
    operator: string;
    compareTo?: string;
    passed: boolean;
    /** Why the two sides couldn't be compared, e.g. "abc" isn't a number. */
    note?: string;
};

export type IfElseOutcome = {
    result: boolean;
    match: IfElseData["match"];
    conditions: ConditionOutcome[];
};

// A field holding one variable and nothing else, e.g. {{sheet.row.Amount}} or {{row.[First name]}}.
export const SINGLE_VARIABLE = /^\s*\{\{\s*([A-Za-z_$][\w$]*(?:\.(?:[\w$]+|\[[^\]]+\]))*)\s*\}\}\s*$/;

/** Follows a Handlebars-style path (dots, [bracketed names], list indexes) through the data. Also used by the For each node. */
export function lookup(path: string, context: WorkflowContext): unknown {
    const segments = path.match(/\[[^\]]+\]|[^.]+/g) ?? [];
    if (segments[0] === "this") segments.shift();
    let current: unknown = context;
    for (const segment of segments) {
        if (current === null || typeof current !== "object") return undefined;
        const key = segment.startsWith("[") ? segment.slice(1, -1) : segment;
        if (!Object.hasOwn(current, key)) return undefined;
        current = (current as Record<string, unknown>)[key];
    }
    return current;
}

function resolve(template: string, context: WorkflowContext): unknown {
    const single = SINGLE_VARIABLE.exec(template);
    if (single) return lookup(single[1], context);
    try {
        return Handlebars.compile(template, { noEscape: true })(context);
    } catch (error) {
        const reason = error instanceof Error ? error.message.split("\n")[0] : "";
        throw new NonRetriableError(`If/Else can't read "${template.slice(0, 80)}". ${reason}`.trim());
    }
}

/** A value as text: nothing is empty, lists and objects are their JSON. Also used by the Modify node. */
export function toText(value: unknown): string {
    if (value === undefined || value === null) return "";
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") return String(value);
    if (value instanceof Date) return value.toISOString();
    try {
        return JSON.stringify(value) ?? "";
    } catch {
        return String(value);
    }
}

const toNumber = (value: unknown) => {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    return typeof value === "string" ? parseNumber(value) : null;
};

// For "is equal to": leading zeros usually mean a code (007, 0123) that must match exactly.
const toEqualityNumber = (value: unknown) =>
    typeof value === "string" && /^[+-]?0\d/.test(value.trim()) ? null : toNumber(value);

const toTime = (value: unknown, now: number) => {
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime();
    // Small numbers are Unix seconds, large ones milliseconds.
    if (typeof value === "number") return Number.isFinite(value) ? (Math.abs(value) < 1e11 ? value * 1000 : value) : null;
    return typeof value === "string" ? parseTime(value, now) : null;
};

const TRUE_WORDS = new Set(["true", "yes", "y", "on", "1", "checked"]);
const FALSE_WORDS = new Set(["false", "no", "n", "off", "0", "unchecked"]);
const toBoolean = (value: unknown) => {
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value === 1 ? true : value === 0 ? false : null;
    if (typeof value !== "string") return null;
    const word = value.trim().toLowerCase();
    return TRUE_WORDS.has(word) ? true : FALSE_WORDS.has(word) ? false : null;
};

const isEmpty = (value: unknown) => {
    if (value === undefined || value === null) return true;
    if (typeof value === "string") return !value.trim();
    if (Array.isArray(value)) return value.length === 0;
    if (typeof value === "object" && !(value instanceof Date)) return Object.keys(value).length === 0;
    return false;
};

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);
const quoted = (value: unknown) => {
    const text = toText(value).trim();
    return text ? `"${clip(text, 60)}"` : "An empty value";
};

function evaluateCondition(condition: IfElseCondition, context: WorkflowContext, ignoreCase: boolean, now: number): ConditionOutcome {
    const info = operatorInfo(condition.operator);
    const left = resolve(condition.value, context);
    const right = info.unary ? undefined : resolve(condition.compareTo, context);
    const outcome = (passed: boolean, note?: string): ConditionOutcome => ({
        value: clip(toText(left), 300),
        operator: info.label,
        ...(info.unary ? {} : { compareTo: clip(toText(right), 300) }),
        passed,
        ...(note ? { note } : {}),
    });

    switch (info.kind) {
        case "any":
            return outcome(condition.operator === "is_empty" ? isEmpty(left) : !isEmpty(left));
        case "boolean": {
            const flag = toBoolean(left);
            if (flag === null) return outcome(false, `${quoted(left)} isn't true or false.`);
            return outcome(condition.operator === "is_true" ? flag : !flag);
        }
        case "number": {
            const a = toNumber(left);
            const b = toNumber(right);
            if (a === null || b === null) return outcome(false, `${quoted(a === null ? left : right)} isn't a number.`);
            const passed = { gt: a > b, gte: a >= b, lt: a < b, lte: a <= b }[condition.operator as "gt" | "gte" | "lt" | "lte"];
            return outcome(passed);
        }
        case "date": {
            const a = toTime(left, now);
            const b = toTime(right, now);
            if (a === null || b === null) return outcome(false, `${quoted(a === null ? left : right)} isn't a date.`);
            return outcome(condition.operator === "after" ? a > b : a < b);
        }
        default: {
            const fold = (value: unknown) => {
                const text = toText(value).trim();
                return ignoreCase ? text.toLowerCase() : text;
            };
            if (condition.operator === "equals" || condition.operator === "not_equals") {
                const a = toEqualityNumber(left);
                const b = toEqualityNumber(right);
                const same = a !== null && b !== null ? a === b : fold(left) === fold(right);
                return outcome(condition.operator === "equals" ? same : !same);
            }
            const text = fold(left);
            const part = fold(right);
            if (condition.operator === "contains") return outcome(text.includes(part));
            if (condition.operator === "not_contains") return outcome(!text.includes(part));
            if (condition.operator === "starts_with") return outcome(text.startsWith(part));
            return outcome(text.endsWith(part));
        }
    }
}

/** Checks every condition (all of them, so the history shows each one) and combines the results. */
export function evaluateIfElse(data: IfElseData, context: WorkflowContext, now = Date.now()): IfElseOutcome {
    const conditions = data.conditions.map((condition) => evaluateCondition(condition, context, data.ignoreCase, now));
    const result = data.match === "all" ? conditions.every((item) => item.passed) : conditions.some((item) => item.passed);
    return { result, match: data.match, conditions };
}
