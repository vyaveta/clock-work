/**
 * "Sent today" for the campaign page. A day starts at the person's own midnight, in the time zone of their browser,
 * and the server does not know it, so the server sends the times emails went out and the browser counts them.
 * Pure, so the counting is tested without a browser.
 */

/** The start of the local day that `now` falls in, as milliseconds since 1970. Daylight saving days (23 or 25 hours) are handled by the clock itself. */
export const startOfLocalDay = (now: number) => {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return start.getTime();
};

/** How many of `times` are at or after `since`. */
export const countSince = (times: readonly number[], since: number) => times.filter((at) => at >= since).length;

/** The count as the page shows it: a dash until the browser has counted, then the number in the person's own format ("1,234"). */
export const formatSentToday = (count: number | null, locale?: string) => (count === null ? "—" : count.toLocaleString(locale));

/** "job email" for exactly one, "job emails" for any other number, and for the dash. */
export const sentTodayNoun = (count: number | null) => (count === 1 ? "job email" : "job emails");
