// Settings of the Google Calendar step, shared by the editor, the runner and the history.

import { WHEN_HINT, isTimeZone, parseWhen, type When } from "./time";

export const CALENDAR_OPERATIONS = {
    create: "Create an event",
    find: "Find events",
    update: "Update an event",
    delete: "Delete an event",
} as const;
export type CalendarOperation = keyof typeof CALENDAR_OPERATIONS;

/** Which stretch of time "Find events" looks at. */
export const CALENDAR_RANGES = {
    today: "Today",
    tomorrow: "Tomorrow",
    week: "Next 7 days",
    month: "Next 30 days",
    custom: "From … to …",
} as const;
export type CalendarRange = keyof typeof CALENDAR_RANGES;

export const MAX_EVENTS = 100;
export const MAX_GUESTS = 100;
/** A week, in minutes. Longer events give an end instead. */
export const MAX_LENGTH = 7 * 24 * 60;

export type GoogleCalendarData = {
    variableName: string;
    operation: CalendarOperation;
    /** "primary" is the account's own calendar. */
    calendarId: string;
    /** Shown in the dialog while the list of calendars is not loaded. */
    calendarName: string;
    /** An IANA zone such as Asia/Kolkata: what typed times mean. */
    timeZone: string;
    title: string;
    start: string;
    end: string;
    /** Minutes, for a new event with no end. */
    length: number;
    location: string;
    description: string;
    /** Email addresses separated by commas. */
    guests: string;
    /** Whether Google emails the guests about it. */
    notify: boolean;
    /** Add a Google Meet link. */
    meet: boolean;
    /** An event's id or link (update, delete). */
    calendarEvent: string;
    range: CalendarRange;
    from: string;
    to: string;
    /** Words to look for (find). */
    search: string;
    limit: number;
};

const oneOf = <T extends object>(value: unknown, options: T, fallback: keyof T) =>
    typeof value === "string" && Object.hasOwn(options, value) ? value as keyof T : fallback;
const text = (value: unknown) => typeof value === "string" ? value : "";
const whole = (value: unknown, fallback: number, most: number) => {
    const number = Number(value ?? fallback);
    return Number.isInteger(number) ? Math.min(Math.max(number, 1), most) : fallback;
};

/** Saved node data, with defaults for anything missing or unknown. */
export function toGoogleCalendarData(data?: Partial<GoogleCalendarData> | Record<string, unknown>): GoogleCalendarData {
    const raw = (data ?? {}) as Record<string, unknown>;
    return {
        variableName: typeof raw.variableName === "string" ? raw.variableName : "calendar",
        operation: oneOf(raw.operation, CALENDAR_OPERATIONS, "create"),
        calendarId: text(raw.calendarId) || "primary",
        calendarName: text(raw.calendarName),
        timeZone: text(raw.timeZone),
        title: text(raw.title),
        start: text(raw.start),
        end: text(raw.end),
        length: whole(raw.length, 30, MAX_LENGTH),
        location: text(raw.location),
        description: text(raw.description),
        guests: text(raw.guests),
        notify: raw.notify !== false,
        meet: raw.meet === true,
        calendarEvent: text(raw.calendarEvent),
        range: oneOf(raw.range, CALENDAR_RANGES, "week"),
        from: text(raw.from),
        to: text(raw.to),
        search: text(raw.search),
        limit: whole(raw.limit, 10, MAX_EVENTS),
    };
}

const EMAIL = /^[^\s@,;<>()"]+@[^\s@,;<>()"]+\.[^\s@,;<>()"]+$/;

/** "Ann <ann@x.com>, bob@y.com" and lists on separate lines. Repeats are dropped. */
export function parseGuests(input: string) {
    const parts = input.split(/[,;\n]+/).flatMap((part) => {
        const angled = part.match(/<([^<>]*)>/);
        return angled ? [angled[1]] : part.trim().split(/\s+/);
    }).map((part) => part.trim()).filter(Boolean);
    const emails: string[] = [];
    const invalid: string[] = [];
    for (const part of parts) {
        if (!EMAIL.test(part)) invalid.push(part);
        else if (!emails.some((email) => email.toLowerCase() === part.toLowerCase())) emails.push(part);
    }
    return { emails, invalid };
}

/** The event id in a bare id or in an event link from Google Calendar. Null when it is neither. */
export function parseEventId(input: string) {
    let value = input.trim();
    if (/^https?:\/\//i.test(value)) {
        const encoded = value.match(/[?&]eid=([^&#\s]+)/)?.[1] ?? value.match(/\/eventedit\/([^/?#\s]+)/)?.[1];
        if (!encoded) return null;
        try {
            // "eid" is base64 of "<event id> <calendar>".
            const base64 = decodeURIComponent(encoded).replace(/-/g, "+").replace(/_/g, "/");
            value = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")).split(" ")[0];
        } catch {
            return null;
        }
    }
    return /^[A-Za-z0-9_-]{5,1024}$/.test(value) ? value : null;
}

/** When an event runs. For whole days `last` is the last day itself. */
export type EventSpan = { allDay: true; first: string; last: string } | { allDay: false; from: number; to: number };

/** A new event's span from its start, its end if given, and otherwise its length. */
export function eventSpan(start: When, end: When | null, length: number): EventSpan | { error: string } {
    if (start.allDay) {
        if (end && !end.allDay) return { error: "The start is a whole day, so the end must be a date too." };
        const last = end?.allDay ? end.date : start.date;
        return last < start.date ? { error: "It ends before it starts." } : { allDay: true, first: start.date, last };
    }
    if (end?.allDay) return { error: "The start has a time, so the end needs a time too." };
    const to = end ? end.at : start.at + length * 60_000;
    return to <= start.at ? { error: "It ends before it starts." } : { allDay: false, from: start.at, to };
}

/** Typed as it is, so it can be checked while editing. */
const literal = (value: string) => !!value.trim() && !value.includes("{{");

type Problem = { field: keyof GoogleCalendarData; message: string };

/** What is missing or wrong before the step can run, if anything. */
export function calendarProblem(data: GoogleCalendarData): Problem | null {
    const problem = (field: keyof GoogleCalendarData, message: string): Problem => ({ field, message });
    const { operation } = data;
    if (operation === "update" || operation === "delete") {
        if (!data.calendarEvent.trim()) return problem("calendarEvent", "Enter the event's id or link, or a variable that holds it.");
        if (literal(data.calendarEvent) && !parseEventId(data.calendarEvent)) return problem("calendarEvent", "That is not a Google Calendar event id or link.");
    }
    if (operation === "create") {
        if (!data.title.trim()) return problem("title", "Give the event a title.");
        if (!data.start.trim()) return problem("start", "Say when it starts.");
    }
    if (operation === "find" && data.range === "custom") {
        if (!data.from.trim()) return problem("from", "Say where to start looking.");
        if (!data.to.trim()) return problem("to", "Say where to stop looking.");
    }
    if (operation === "update" && !data.meet && ![data.title, data.start, data.end, data.location, data.description, data.guests].some((value) => value.trim())) {
        return problem("title", "Fill in what should change.");
    }
    if (operation === "delete") return null;
    if (!isTimeZone(data.timeZone)) return problem("timeZone", "Choose a time zone from the list.");

    const read = (value: string) => parseWhen(value, { zone: data.timeZone, now: Date.now() });
    const times = operation === "find" ? (data.range === "custom" ? ["from", "to"] as const : []) : ["start", "end"] as const;
    for (const field of times) {
        if (literal(data[field]) && !read(data[field])) return problem(field, WHEN_HINT);
    }
    if (operation === "find") return null;

    if (operation === "create" && literal(data.start) && literal(data.end)) {
        const span = eventSpan(read(data.start)!, read(data.end), data.length);
        if ("error" in span) return problem("end", span.error);
    }
    if (literal(data.guests)) {
        const { emails, invalid } = parseGuests(data.guests);
        if (invalid.length) return problem("guests", `Not an email address: ${invalid[0].slice(0, 60)}`);
        if (emails.length > MAX_GUESTS) return problem("guests", `Invite at most ${MAX_GUESTS} people.`);
    }
    return null;
}

/** The line under the node on the canvas. */
export function describeGoogleCalendar(data: GoogleCalendarData) {
    if (calendarProblem(data)) return "";
    const label = CALENDAR_OPERATIONS[data.operation];
    if (data.operation === "create") return `${label} · ${data.title.trim()}`;
    if (data.operation === "find") return `${label} · ${data.range === "custom" ? "chosen dates" : CALENDAR_RANGES[data.range].toLowerCase()}`;
    return label;
}

/** What each operation hands to later steps, below the result name. */
export const CALENDAR_OUTPUTS: Record<CalendarOperation, [path: string, description: string][]> = {
    create: [["id", "The new event's id"], ["link", "Link to open it"], ["meetLink", "The Google Meet link, if one was added"], ["start", "When it starts"], ["end", "When it ends"], ["title", "Its title"]],
    find: [["agenda", "The events as lines of text, ready for an email"], ["count", "How many were found"], ["events", "The events, each with title, start, end, location, link, meetLink and guests"], ["events.[0].id", "The first event's id"]],
    update: [["id", "The event's id"], ["link", "Link to open it"], ["meetLink", "Its Google Meet link, if it has one"], ["title", "Its title now"], ["start", "When it starts now"], ["end", "When it ends now"]],
    delete: [["id", "The deleted event's id"]],
};
