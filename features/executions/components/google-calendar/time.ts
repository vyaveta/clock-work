// Dates and times as people and variables write them, read in the step's time zone.
// Shared by the dialog (to check what is typed) and the runner.

/** A whole day, or a moment. */
export type When = { allDay: true; date: string } | { allDay: false; at: number };

export const WHEN_HINT = "Write a date and time like 2026-12-20 15:00, tomorrow 9am or in 2 hours. A date alone means the whole day.";

const DAY = 86_400_000;
const UNITS: Record<string, number> = { minute: 60_000, min: 60_000, hour: 3_600_000, hr: 3_600_000, day: DAY, week: 7 * DAY };
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const pad = (value: number) => String(value).padStart(2, "0");

export function isTimeZone(zone: string) {
    if (!zone) return false;
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: zone });
        return true;
    } catch {
        return false;
    }
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** What a clock in the zone shows at that moment. */
function wallClock(at: number, zone: string) {
    let formatter = formatters.get(zone);
    if (!formatter) {
        formatter = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
        formatters.set(zone, formatter);
    }
    const parts = formatter.formatToParts(at);
    const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((item) => item.type === type)?.value);
    return { year: part("year"), month: part("month"), day: part("day"), hour: part("hour"), minute: part("minute"), second: part("second") };
}

/** Milliseconds the zone is ahead of UTC at that moment. */
function offsetAt(at: number, zone: string) {
    const whole = Math.floor(at / 1000) * 1000;
    const local = wallClock(whole, zone);
    return Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second) - whole;
}

/**
 * The moment a clock in the zone shows that date and time. A time the clocks skip moves on by
 * the gap; a time they show twice means the first one.
 */
export function instantOf(date: string, hour: number, minute: number, second: number, zone: string) {
    const [year, month, day] = date.split("-").map(Number);
    const wall = Date.UTC(year, month - 1, day, hour, minute, second);
    const candidates = [wall - offsetAt(wall - DAY, zone), wall - offsetAt(wall + DAY, zone)];
    const exact = candidates.filter((at) => at + offsetAt(at, zone) === wall);
    return exact.length ? Math.min(...exact) : Math.max(...candidates);
}

export function dateOf(at: number, zone: string) {
    const { year, month, day } = wallClock(at, zone);
    return `${year}-${pad(month)}-${pad(day)}`;
}

export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** "2026-12-20T15:00:00+05:30": the form Google wants, with the zone's offset at that moment. */
export function rfc3339(at: number, zone: string) {
    const { hour, minute, second } = wallClock(at, zone);
    const offset = Math.round(offsetAt(at, zone) / 60_000);
    const away = Math.abs(offset);
    return `${dateOf(at, zone)}T${pad(hour)}:${pad(minute)}:${pad(second)}${offset < 0 ? "-" : "+"}${pad(Math.floor(away / 60))}:${pad(away % 60)}`;
}

/** "15:00", "3pm", "3:30 p.m.". A bare number is not taken as a time. */
function readTime(text: string) {
    const match = text.match(/^(\d{1,2})(?::(\d{2}))?(?::(\d{2})(?:\.\d+)?)?\s*(?:([ap])\.?m\.?)?$/);
    if (!match || (match[2] === undefined && !match[4])) return null;
    let hour = Number(match[1]);
    const minute = Number(match[2] ?? 0);
    const second = Number(match[3] ?? 0);
    if (match[4]) {
        if (hour < 1 || hour > 12) return null;
        hour = (hour % 12) + (match[4] === "p" ? 12 : 0);
    }
    return hour < 24 && minute < 60 && second < 60 ? { hour, minute, second } : null;
}

function realDate(year: number, month: number, day: number) {
    const date = new Date(Date.UTC(year, month - 1, day));
    return year >= 1970 && year <= 9999 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
}

const monthNumber = (word: string) => MONTHS.findIndex((name) => word === name || word === name.slice(0, 3) || (word === "sept" && name === "september")) + 1;

/** The date at the start of the text, and what follows it. */
function readDate(text: string, now: number, zone: string): { date: string; rest: string } | null {
    const found = (date: string | null, match: RegExpMatchArray) => date ? { date, rest: text.slice(match[0].length) } : null;

    let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (match) return found(realDate(Number(match[1]), Number(match[2]), Number(match[3])), match);

    match = text.match(/^(today|tomorrow)\b/);
    if (match) return found(addDays(dateOf(now, zone), match[1] === "today" ? 0 : 1), match);

    // "15 December 2026" and "December 15, 2026".
    match = text.match(/^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+),? (\d{4})/);
    if (match) return found(monthNumber(match[2]) ? realDate(Number(match[3]), monthNumber(match[2]), Number(match[1])) : null, match);
    match = text.match(/^([a-z]+) (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})/);
    if (match) return found(monthNumber(match[1]) ? realDate(Number(match[3]), monthNumber(match[1]), Number(match[2])) : null, match);

    return null;
}

/**
 * Reads one date or time. Null when it is not one of the forms understood: a form like 12/01/2026
 * means different days to different people, so it is refused and not guessed.
 */
export function parseWhen(input: string, { zone, now }: { zone: string; now: number }): When | null {
    const original = input.trim().replace(/\s+/g, " ");
    const text = original.toLowerCase();
    if (!text || !isTimeZone(zone)) return null;
    const moment = (at: number): When | null => Number.isFinite(at) ? { allDay: false, at } : null;

    // With its own offset: 2026-12-20T15:00:00+05:30 or ...Z.
    const iso = text.match(/^(\d{4}-\d{2}-\d{2})[t ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?) ?(z|[+-]\d{2}:?\d{2})$/);
    if (iso) return moment(Date.parse(`${iso[1]}T${iso[2]}${iso[3] === "z" ? "Z" : iso[3].replace(/^([+-]\d{2})(\d{2})$/, "$1:$2")}`));
    // An email's date: "Tue, 15 Dec 2026 10:00:00 +0530".
    if (/^(?:[a-z]{3}, )?\d{1,2} [a-z]{3} \d{4} \d{2}:\d{2}(?::\d{2})? (?:[+-]\d{4}|gmt|utc)(?: \([a-z]+\))?$/.test(text)) {
        return moment(Date.parse(original.replace(/ \([A-Za-z]+\)$/, "")));
    }

    if (text === "now") return moment(now);
    const ahead = text.match(/^in (\d{1,5}) ?(minute|min|hour|hr|day|week)s?$/);
    if (ahead) return moment(now + Number(ahead[1]) * UNITS[ahead[2]]);

    // A day, then perhaps a time. A leading weekday ("Tuesday, ...") adds nothing to a full date.
    const read = readDate(text.replace(/^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,? (?=\d|[a-z]{3,} \d)/, ""), now, zone);
    if (!read) return null;
    const rest = read.rest.replace(/^(?:,? at |, | |t(?=\d))/, "");
    if (!rest) return { allDay: true, date: read.date };
    if (rest === read.rest) return null;
    const time = readTime(rest);
    return time ? moment(instantOf(read.date, time.hour, time.minute, time.second, zone)) : null;
}
