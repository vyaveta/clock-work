import "server-only";
import Handlebars from "handlebars";
import { NonRetriableError } from "inngest";
import type { WorkflowContext } from "@/features/executions/types";
import { SINGLE_VARIABLE, lookup } from "@/features/executions/components/if-else/evaluate";
import { typedItems } from "./config";

/**
 * Turns the "items" setting of a For each node into the list to loop over. The rules are also
 * written up for users in documentation/LOOP_AND_WEBHOOK_NODES.md; keep the two in step.
 *
 * - A field that is exactly one variable, like {{googleSheet.rows}}, keeps the variable's own value.
 * - Any other field, like typed items or "{{a}}, {{b}}", is filled in as text.
 * - A list is used as it is. Text that is a JSON list ("[1, 2]") becomes that list. Any other
 *   text is split into items at line breaks, commas and semicolons, so "a@x.com, b@y.com" and
 *   one address per line both work. Spaces around items and blank items are dropped.
 * - Nothing, "" or an empty list is a list with no items, and the loop finishes straight away.
 * - A variable that doesn't exist is an error, not an empty list: it is nearly always a typo,
 *   and a loop that silently does nothing would look like it worked.
 */

export function readList(template: string, context: WorkflowContext): unknown[] {
    const single = SINGLE_VARIABLE.exec(template);
    let value: unknown;
    if (single) {
        value = lookup(single[1], context);
        if (value === undefined) {
            throw new NonRetriableError(`For each: "{{${single[1]}}}" has no value in this run. Check the variable's name, and that the step that makes it comes before this one.`);
        }
    } else {
        try {
            value = Handlebars.compile(template, { noEscape: true })(context);
        } catch (error) {
            const reason = error instanceof Error ? error.message.split("\n")[0] : "";
            throw new NonRetriableError(`For each can't read "${template.slice(0, 80)}". ${reason}`.trim());
        }
    }

    if (value === null) return [];
    if (Array.isArray(value)) return value;
    if (typeof value === "string") return typedItems(value);
    if (typeof value === "number" || typeof value === "boolean") return [value];
    throw new NonRetriableError(
        `For each: ${single ? `"{{${single[1]}}}"` : "That"} is a single record, not a list. Use a list, such as a Google Sheets node's rows, or a field that holds one.`,
    );
}
