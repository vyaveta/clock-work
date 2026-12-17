import type { QueryClient } from "@tanstack/react-query"

/**
 * Asks again every query that failed. A failed query keeps its error until it is asked again, so a page that only
 * renders again would meet the same error at once: "Try again" starts here. A query that is on screen is fetched
 * straight away; one that is not is fetched when its component comes back.
 *
 * Each failed query is reset by its own key, because the refetch that follows a reset looks for the queries it was
 * given again, and a filter on "has failed" no longer matches them by then.
 */
export function retryFailedQueries(queryClient: QueryClient) {
    const failed = queryClient.getQueryCache().findAll({ predicate: (query) => query.state.status === "error" });
    for (const query of failed) void queryClient.resetQueries({ queryKey: query.queryKey, exact: true });
}
