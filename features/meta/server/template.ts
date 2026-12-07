import "server-only";
import Handlebars from "handlebars";
import type { WorkflowContext } from "@/features/executions/types";

/** Fills {{variables}} from earlier nodes. Text is not HTML-escaped: it goes to Meta as plain text. */
export const fill = (template: string | undefined, context: WorkflowContext) =>
    template ? Handlebars.compile(template, { noEscape: true })(context).trim() : "";

export const isWebUrl = (value: string) => {
    try {
        const url = new URL(value);
        return url.protocol === "https:" || url.protocol === "http:";
    } catch {
        return false;
    }
};

export const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
