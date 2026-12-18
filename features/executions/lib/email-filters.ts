/**
 * The filters of the sent emails page, as its URL spells them. Pure, so the page, its query and its filter bar agree on
 * what a URL means.
 *
 * Days are plain calendar days ("2026-12-18") in the viewer's own time zone, and the URL names that zone, so "today" is
 * the viewer's today and not the server's. An email sent at 02:00 in India on the 18th belongs to the 18th.
 */

export const EMAIL_SORTS = ["newest", "oldest", "most"] as const;
export type EmailSort = (typeof EMAIL_SORTS)[number];

/** The most times one address can be asked for: more than any inbox gets from a job search. */
export const MAX_TIMES = 9999;

/** Far past the last page anyone has, so an absurd page number in a URL is just an empty page. */
const MAX_PAGE = 100_000;

export type SentEmailFilters = {
    status?: "sent" | "failed";
    /** A workflow id, or "campaign" for job campaign emails. */
    source?: string;
    q?: string;
    page: number;
    /** The first and the last day to show (both included), as YYYY-MM-DD in `timeZone`. Either may be missing. */
    since?: string;
    until?: string;
    /** The IANA zone the days are in. UTC when the URL has none, or one nobody knows. */
    timeZone: string;
    /** Only emails that carry files, or only those that carry none. */
    files?: "with" | "without";
    /** How many emails were sent to the same address (all time): at least `timesMin`, at most `timesMax`. */
    timesMin?: number;
    timesMax?: number;
    sort: EmailSort;
};

type Params = Record<string, string | string[] | undefined>;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The day when it is a real calendar day in a sensible year, else undefined. */
export function validDay(value: string | undefined) {
    const match = value ? DAY.exec(value) : null;
    if (!match) return undefined;
    const [year, month, date] = match.slice(1).map(Number);
    if (year < 2000 || year > 2100) return undefined;
    const check = new Date(Date.UTC(year, month - 1, date));
    return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === date ? value : undefined;
}

/** The zone's name when this runtime knows it, else undefined. */
export function validZone(value: string | undefined) {
    if (!value || value.length > 64) return undefined;
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: value });
        return value;
    } catch {
        return undefined;
    }
}

/** A count from 1 to MAX_TIMES written with digits only, else undefined. */
export function parseCount(value: string | undefined) {
    if (!value || !/^\d{1,6}$/.test(value)) return undefined;
    const number = Number(value);
    return number >= 1 && number <= MAX_TIMES ? number : undefined;
}

/** The first value of each parameter, which is the one the page uses when a URL repeats one. */
export function firstValues(search: Iterable<[string, string]>): Params {
    const values = new Map<string, string>();
    for (const [key, value] of search) if (!values.has(key)) values.set(key, value);
    return Object.fromEntries(values);
}

/** Reads the filters from the page's URL. Anything that doesn't make sense is left out, never an error. */
export function parseEmailFilters(params: Params): SentEmailFilters {
    const one = (key: string) => (Array.isArray(params[key]) ? params[key][0] : params[key])?.trim() || undefined;
    const status = one("status");
    const files = one("files");
    const sort = one("sort");
    let since = validDay(one("since"));
    let until = validDay(one("until"));
    // The days read the same in either order, so a range typed backwards still finds something.
    if (since && until && since > until) [since, until] = [until, since];
    let timesMin = parseCount(one("timesMin"));
    let timesMax = parseCount(one("timesMax"));
    if (timesMin && timesMax && timesMin > timesMax) [timesMin, timesMax] = [timesMax, timesMin];
    return {
        status: status === "sent" || status === "failed" ? status : undefined,
        source: one("source")?.slice(0, 100),
        q: one("q")?.slice(0, 100),
        page: Math.min(MAX_PAGE, Math.max(1, Number.parseInt(one("page") ?? "1", 10) || 1)),
        since,
        until,
        timeZone: validZone(one("tz")) ?? "UTC",
        files: files === "with" || files === "without" ? files : undefined,
        timesMin,
        timesMax,
        sort: sort === "oldest" || sort === "most" ? sort : "newest",
    };
}

/** Whether anything narrows the list. The order doesn't. */
export const hasEmailFilters = (filters: SentEmailFilters) =>
    Boolean(filters.status || filters.source || filters.q || filters.since || filters.until || filters.files || filters.timesMin || filters.timesMax);

// ---- days and time zones ----

/** A day moved by some days, both as YYYY-MM-DD. */
export function addDays(day: string, count: number) {
    const [year, month, date] = day.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, date + count)).toISOString().slice(0, 10);
}

const zoneFormats = new Map<string, Intl.DateTimeFormat>();

/** How far ahead of UTC a zone is at an instant, in milliseconds (India: +5:30). */
export function zoneOffset(instant: number, timeZone: string) {
    let format = zoneFormats.get(timeZone);
    if (!format) {
        format = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
        zoneFormats.set(timeZone, format);
    }
    const parts = Object.fromEntries(format.formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
    const wallClock = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
    return wallClock - Math.floor(instant / 1000) * 1000;
}

/** The moment a calendar day starts in a zone. */
export function startOfDay(day: string, timeZone: string) {
    const [year, month, date] = day.split("-").map(Number);
    const wall = Date.UTC(year, month - 1, date);
    // The offset depends on the day (clocks change), so it is worked out at a first guess and checked again.
    let instant = wall - zoneOffset(wall, timeZone);
    instant = wall - zoneOffset(instant, timeZone);
    return new Date(instant);
}

/** The moments the days start and end at: `from` is included, `to` (the start of the day after the last day) is not. */
export function dayRange({ since, until, timeZone }: Pick<SentEmailFilters, "since" | "until" | "timeZone">) {
    return {
        from: since ? startOfDay(since, timeZone) : undefined,
        to: until ? startOfDay(addDays(until, 1), timeZone) : undefined,
    };
}

/** Today in the browser's own zone, as YYYY-MM-DD. For the browser only: a server's "today" is not the viewer's. */
export function localDay(now = new Date()) {
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export const DATE_PRESETS = [
    { id: "today", label: "Today" },
    { id: "yesterday", label: "Yesterday" },
    { id: "week", label: "Last 7 days" },
    { id: "month30", label: "Last 30 days" },
    { id: "thisMonth", label: "This month" },
] as const;
export type DatePreset = (typeof DATE_PRESETS)[number]["id"];

/** The days a shortcut stands for, given today. The last 7 days include today. */
export function presetDays(preset: DatePreset, today: string): { since: string; until: string } {
    switch (preset) {
        case "today": return { since: today, until: today };
        case "yesterday": return { since: addDays(today, -1), until: addDays(today, -1) };
        case "week": return { since: addDays(today, -6), until: today };
        case "month30": return { since: addDays(today, -29), until: today };
        case "thisMonth": return { since: `${today.slice(0, 8)}01`, until: today };
    }
}

// ---- words ----

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const formatDay = (day: string, withYear: boolean) => {
    const [year, month, date] = day.split("-").map(Number);
    return `${MONTHS[month - 1]} ${date}${withYear ? `, ${year}` : ""}`;
};

/** "Dec 1 – Dec 18, 2026". The same in the server and the browser: it never asks what day it is. */
export function describeDays(since?: string, until?: string) {
    if (since && until) {
        if (since === until) return formatDay(since, true);
        const sameYear = since.slice(0, 4) === until.slice(0, 4);
        return `${formatDay(since, !sameYear)} – ${formatDay(until, true)}`;
    }
    if (since) return `Since ${formatDay(since, true)}`;
    if (until) return `Until ${formatDay(until, true)}`;
    return "";
}

const times = (count: number) => `${count} ${count === 1 ? "time" : "times"}`;

/** "Emailed once", "Emailed 3+ times", "Emailed 2–5 times". */
export function describeTimes(min?: number, max?: number) {
    if (min && max) {
        if (min === max) return min === 1 ? "Emailed once" : `Emailed ${times(min)}`;
        return `Emailed ${min}–${max} times`;
    }
    if (min) return `Emailed ${min}+ times`;
    if (max) return `Emailed up to ${times(max)}`;
    return "";
}

export const TIMES_PRESETS = [
    { label: "Only once", hint: "No follow-up yet", min: 1, max: 1 },
    { label: "2 or more", hint: "Followed up, or repeated", min: 2 },
    { label: "3 or more", min: 3 },
    { label: "5 or more", min: 5 },
    { label: "10 or more", min: 10 },
] as { label: string; hint?: string; min?: number; max?: number }[];
