import { RESERVED_NAMES } from "@/features/executions/components/for-each/config";

const VARIABLE_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** What is wrong with the name a step saves its result under, or null. */
export function resultNameProblem(name: string) {
    if (!VARIABLE_NAME.test(name)) return "Name the result with letters, numbers and underscores, starting with a letter.";
    if (RESERVED_NAMES.includes(name)) return `The workflow uses "${name}" itself. Pick another name.`;
    return null;
}

/** The text of a step's message, however it was saved. */
export const textOf = (value: unknown, fallback = "") => (typeof value === "string" ? value : fallback);
