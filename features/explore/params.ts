import { parseAsInteger, parseAsString, parseAsStringLiteral } from "nuqs/server";
import { PAGINATION } from "@/config/constants";

/** Popular: stars plus the people who forked it. */
export const EXPLORE_SORTS = ["popular", "stars", "forks", "newest"] as const;
export type ExploreSort = (typeof EXPLORE_SORTS)[number];

/** Everyone's public workflows, the ones you starred, or your own public ones. */
export const EXPLORE_FILTERS = ["all", "starred", "mine"] as const;
export type ExploreFilter = (typeof EXPLORE_FILTERS)[number];

/** Twelve fills the card grid evenly at two, three and four columns. */
export const EXPLORE_PAGE_SIZE = 12;

export const exploreParams = {
    page: parseAsInteger.withDefault(PAGINATION.DEFAULT_PAGE).withOptions({ clearOnDefault: true }),
    search: parseAsString.withDefault("").withOptions({ clearOnDefault: true }),
    tag: parseAsString.withDefault("").withOptions({ clearOnDefault: true }),
    sort: parseAsStringLiteral(EXPLORE_SORTS).withDefault("popular").withOptions({ clearOnDefault: true }),
    filter: parseAsStringLiteral(EXPLORE_FILTERS).withDefault("all").withOptions({ clearOnDefault: true }),
};
