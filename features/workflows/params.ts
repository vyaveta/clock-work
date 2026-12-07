import { PAGINATION } from "@/config/constants";
import {
    createParser,
    parseAsInteger,
    parseAsString,
    parseAsStringLiteral,
} from "nuqs/server";

export const WORKFLOW_SORTS = ["updated", "created", "name"] as const;
export type WorkflowSort = (typeof WORKFLOW_SORTS)[number];

/** Twelve fills the card grid evenly at two, three and four columns. */
export const WORKFLOWS_PAGE_SIZE = 12;

const pageSizeParser = createParser({
    parse(value) {
        const parsed = parseAsInteger.parse(value);

        if (parsed === null) {
            return null;
        }

        return Math.min(
            PAGINATION.MAX_PAGE_SIZE,
            Math.max(PAGINATION.MIN_PAGE_SIZE, parsed)
        );
    },

    serialize(value) {
        return String(value);
    },
});

export const workflowsParams = {
    page: parseAsInteger
        .withDefault(PAGINATION.DEFAULT_PAGE)
        .withOptions({ clearOnDefault: true }),

    pageSize: pageSizeParser
        .withDefault(WORKFLOWS_PAGE_SIZE)
        .withOptions({ clearOnDefault: true }),

    search: parseAsString
        .withDefault("")
        .withOptions({ clearOnDefault: true }),

    sort: parseAsStringLiteral(WORKFLOW_SORTS)
        .withDefault("updated")
        .withOptions({ clearOnDefault: true }),
};


export const workflowsSearchParams = {
    page: parseAsInteger.withDefault(PAGINATION.DEFAULT_PAGE).withOptions({ clearOnDefault: true }),
    pageSize: parseAsInteger.withDefault(PAGINATION.DEFAULT_PAGE_SIZE).withOptions({ clearOnDefault: true }),
    search: parseAsString.withDefault("").withOptions({ clearOnDefault: true }),
}