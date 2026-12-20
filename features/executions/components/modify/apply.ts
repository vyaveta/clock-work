import Handlebars from "handlebars";
import { parseNumber } from "@/features/executions/components/if-else/config";
import { SINGLE_VARIABLE, lookup, toText } from "@/features/executions/components/if-else/evaluate";
import type { WorkflowContext } from "@/features/executions/types";
import {
    NOTHING_TO_REMOVE, REMOVED, actionInfo, nameProblem, parseName, parseYesNo,
    type ChangeOutcome, type ModifyChange, type ValueType,
} from "./config";

/**
 * How the Modify node changes the run's data. The rules are also written up for users in
 * documentation/MODIFY_NODE.md; keep the two in step.
 *
 * 1. The changes run top to bottom, and each one sees what the ones above it did.
 * 2. A value is filled in from the run's data. A field that is exactly one variable, like
 *    {{row.Amount}}, keeps the variable's own value (a number stays a number, a list stays a list);
 *    anything else, like "Hi {{name}}", becomes text. A type other than "auto" reads the value as
 *    that type instead. A variable with no value fills in as empty text.
 * 3. The data is never changed in place: a change builds a new copy of the variables it touches
 *    and leaves every other one as it was, so what a step changed is easy to see in the history.
 * 4. Anything that can't be done fails the step with the change's number and the reason, instead of
 *    guessing: text where a number is needed, a list where text is needed, a missing variable.
 */

Handlebars.registerHelper("json", (value: unknown) => new Handlebars.SafeString(JSON.stringify(value, null, 2)));

/** A change that can't be made. `outcomes` are the changes made before it, so the history can show how far it got. */
export class ModifyError extends Error {
    constructor(message: string, readonly outcomes: ChangeOutcome[]) {
        super(message);
        this.name = "ModifyError";
    }
}

/** The values one Modify node sets may add up to no more than this many characters. */
export const MAX_TOTAL_CHARS = 1_000_000;
const TOO_BIG = `The variables are getting too big (over ${MAX_TOTAL_CHARS.toLocaleString()} characters in total). Use less data.`;
const MAX_PREVIEW = 100;

type Fail = (message: string) => never;
type Found = { found: true; value: unknown } | { found: false };

const clip = (value: string, max: number) => (value.length > max ? `${value.slice(0, max)}…` : value);

const kindOf = (value: unknown) =>
    value === null || value === undefined ? "empty"
        : Array.isArray(value) ? "a list"
            : typeof value === "object" ? "an object"
                : typeof value === "number" ? "a number"
                    : typeof value === "boolean" ? "yes or no"
                        : "text";

/** A value for a message: the text itself in quotes, otherwise what kind of value it is. */
const describeValue = (value: unknown) => (typeof value === "string" ? `"${clip(value, 40)}"` : kindOf(value));

const quote = (value: unknown) => {
    const text = toText(value).trim();
    return text ? `"${clip(text, 60)}"` : "An empty value";
};

const toNumber = (value: unknown) =>
    typeof value === "number" ? (Number.isFinite(value) ? value : null) : typeof value === "string" ? parseNumber(value) : null;

const preview = (value: unknown) => clip(toText(value), MAX_PREVIEW);

/**
 * Handlebars joins a template that is only variables with `+` when escaping is off, so {{a}}{{b}} adds
 * two numbers up (5 and 5 give 10, not 55) and two yes-or-no values make 2. Text in front makes it a
 * join of text; a character that shows nothing does that, and is cut off again afterwards. A template
 * that opens with a block ({{#if}}...) is left alone, because text in front would change how Handlebars
 * trims the lines around it.
 */
const TEXT_FIRST = String.fromCharCode(0x200b); // a zero-width space
const OPENS_WITH_BLOCK = /^\{\{[#^/>]/;

export function render(template: string, context: WorkflowContext): string {
    const guarded = template.startsWith("{{") && !OPENS_WITH_BLOCK.test(template);
    const text = Handlebars.compile(guarded ? TEXT_FIRST + template : template, { noEscape: true })(context);
    return guarded && text.startsWith(TEXT_FIRST) ? text.slice(TEXT_FIRST.length) : text;
}

/** A typed-in field: one variable keeps its value as it is; anything else is filled in as text. */
function resolve(template: string, context: WorkflowContext, fail: Fail): unknown {
    const single = SINGLE_VARIABLE.exec(template);
    if (single) return lookup(single[1], context);
    try {
        return render(template, context);
    } catch (error) {
        const reason = error instanceof Error ? error.message.split("\n")[0] : "";
        return fail(`"${clip(template, 80)}" can't be read. ${reason}`.trim());
    }
}

/** Reads a filled-in value as the type the change asks for. */
function typed(raw: unknown, type: ValueType, fail: Fail): unknown {
    switch (type) {
        case "text":
            return toText(raw);
        case "number":
            return toNumber(raw) ?? fail(`${quote(raw)} isn't a number.`);
        case "boolean":
            return parseYesNo(raw) ?? fail(`${quote(raw)} isn't yes or no.`);
        case "json": {
            if (raw !== null && typeof raw === "object") return raw;
            if (typeof raw === "number" || typeof raw === "boolean") return raw;
            const source = typeof raw === "string" ? raw.trim() : "";
            if (!source) return fail(`${quote(raw)} isn't valid JSON.`);
            try {
                return JSON.parse(source);
            } catch {
                return fail(`${quote(raw)} isn't valid JSON.`);
            }
        }
        default:
            return raw === undefined ? "" : raw;
    }
}

/* Paths. Only plain objects are followed, and nothing is changed in place. */

function readAt(root: WorkflowContext, parts: string[], fail: Fail): Found {
    let current: unknown = root;
    for (const [depth, part] of parts.entries()) {
        if (Array.isArray(current)) {
            return fail(`"${parts.slice(0, depth).join(".")}" is a list, so ${part} can't be reached by name. Changing a list's items by position isn't supported.`);
        }
        if (current === null || typeof current !== "object" || !Object.hasOwn(current, part)) return { found: false };
        current = (current as Record<string, unknown>)[part];
    }
    return { found: true, value: current };
}

/** A copy of the data with `value` at `parts`; variables that don't exist on the way are created. */
function writeAt(root: WorkflowContext, parts: string[], value: unknown, fail: Fail): WorkflowContext {
    const write = (node: unknown, depth: number): Record<string, unknown> => {
        const before = parts.slice(0, depth).join(".");
        if (Array.isArray(node)) fail(`"${before}" is a list, so a change can't reach inside it by name. Changing a list's items by position isn't supported.`);
        if (node !== undefined && node !== null && typeof node !== "object") {
            fail(`"${before}" is ${kindOf(node)}, so it can't have "${parts[depth]}" inside it. Use "Set to" to replace it first.`);
        }
        const base = (node ?? {}) as Record<string, unknown>;
        const key = parts[depth];
        const next = depth === parts.length - 1 ? value : write(Object.hasOwn(base, key) ? base[key] : undefined, depth + 1);
        return { ...base, [key]: next };
    };
    return write(root, 0);
}

/** A copy of the data without the variable at `parts`, which must exist. */
function deleteAt(root: WorkflowContext, parts: string[]): WorkflowContext {
    const remove = (node: Record<string, unknown>, depth: number): Record<string, unknown> => {
        const copy = { ...node };
        const key = parts[depth];
        if (depth === parts.length - 1) delete copy[key];
        else copy[key] = remove(node[key] as Record<string, unknown>, depth + 1);
        return copy;
    };
    return remove(root, 0);
}

/** The two readers above, for other nodes that fill a typed-in value the same way (Supabase, Redis). */
export { resolve as resolveTemplate, typed as readAsType };

export type ModifyResult = {
    /** The data with every change made. Variables nothing touched are the very same values as before. */
    context: WorkflowContext;
    outcomes: ChangeOutcome[];
};

/** Makes the changes, in order. Throws a ModifyError at the first one that can't be made. */
export function applyChanges(changes: ModifyChange[], context: WorkflowContext): ModifyResult {
    const outcomes: ChangeOutcome[] = [];
    let working = context;
    let spent = 0;

    for (const [index, change] of changes.entries()) {
        const where = changes.length > 1 ? `Change ${index + 1}: ` : "";
        const fail: Fail = (message) => {
            throw new ModifyError(`${where}${message}`, outcomes);
        };

        // The settings come from the database, not only from the dialog, so the name is checked again here.
        const nameError = nameProblem(change.name);
        const parts = parseName(change.name);
        if (nameError || !parts) fail(nameError ?? "The variable's name isn't one that can be used.");

        const name = change.name.trim();
        const info = actionInfo(change.action);
        const current = readAt(working, parts, fail);
        const existing = current.found ? current.value : undefined;
        const known = existing !== undefined && existing !== null;
        const missing = `There is no variable called ${name}. Use "Set to" to create it first.`;

        const put = (value: unknown) => {
            spent += typeof value === "string" ? value.length : (JSON.stringify(value)?.length ?? 0);
            if (spent > MAX_TOTAL_CHARS) fail(TOO_BIG);
            working = writeAt(working, parts, value, fail);
            outcomes.push({ variable: name, action: info.label, result: preview(value) });
        };
        const text = (template: string) => toText(resolve(template, working, fail));
        const currentText = (required: boolean): string => {
            if (!known) return required ? fail(missing) : "";
            if (typeof existing === "string") return existing;
            if (typeof existing === "number" || typeof existing === "boolean" || typeof existing === "bigint") return String(existing);
            return fail(`${name} is ${kindOf(existing)}, not text. Use "Set to" to replace it first.`);
        };
        const currentNumber = (required: boolean): number => {
            // Empty cells count as missing, so a count can start from a blank.
            if (!known || (typeof existing === "string" && !existing.trim())) return required ? fail(missing) : 0;
            return toNumber(existing) ?? fail(`${name} is ${describeValue(existing)}, not a number.`);
        };

        switch (change.action) {
            case "set":
                put(typed(resolve(change.value, working, fail), change.type, fail));
                break;
            case "push": {
                const item = typed(resolve(change.value, working, fail), change.type, fail);
                if (known && !Array.isArray(existing)) fail(`${name} is ${describeValue(existing)}, not a list. Use "Set to" to replace it with a list first.`);
                put([...(Array.isArray(existing) ? existing : []), item]);
                break;
            }
            case "append":
            case "prepend": {
                const add = text(change.value);
                const base = currentText(false);
                put(change.action === "append" ? base + add : add + base);
                break;
            }
            case "replace": {
                const base = currentText(true);
                const find = text(change.value);
                if (!find) fail("The text to find is empty.");
                const instead = text(change.replaceWith);
                const pieces = base.split(find);
                // Work out the size before building it: a short text found thousands of times and replaced by a long one is huge.
                if (base.length + (pieces.length - 1) * (instead.length - find.length) > MAX_TOTAL_CHARS) fail(TOO_BIG);
                put(pieces.join(instead));
                break;
            }
            case "upper":
                put(currentText(true).toUpperCase());
                break;
            case "lower":
                put(currentText(true).toLowerCase());
                break;
            case "trim":
                put(currentText(true).trim());
                break;
            case "add":
            case "subtract":
            case "multiply":
            case "divide": {
                const left = currentNumber(change.action === "multiply" || change.action === "divide");
                const operand = resolve(change.value, working, fail);
                const right = toNumber(operand) ?? fail(`${quote(operand)} isn't a number.`);
                if (change.action === "divide" && right === 0) fail("A number can't be divided by zero.");
                const raw = change.action === "add" ? left + right : change.action === "subtract" ? left - right : change.action === "multiply" ? left * right : left / right;
                // Rounded to 15 significant digits, so 0.1 + 0.2 is 0.3 and not 0.30000000000000004.
                const result = Number(raw.toPrecision(15));
                if (!Number.isFinite(result)) fail("The result is too large to keep.");
                put(result);
                break;
            }
            case "remove":
                if (current.found) working = deleteAt(working, parts);
                outcomes.push({ variable: name, action: info.label, result: current.found ? REMOVED : NOTHING_TO_REMOVE });
                break;
        }
    }
    return { context: working, outcomes };
}
