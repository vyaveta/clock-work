import "server-only";
import { NonRetriableError } from "inngest";
import { eventSpan, type EventSpan } from "./config";
import { addDays, dateOf, rfc3339, type When } from "./time";

const API = "https://www.googleapis.com/calendar/v3";

export type GoogleEvent = {
    id: string;
    status?: string;
    eventType?: string;
    summary?: string;
    description?: string;
    location?: string;
    htmlLink?: string;
    hangoutLink?: string;
    start?: { date?: string; dateTime?: string };
    end?: { date?: string; dateTime?: string };
    organizer?: { email?: string };
    attendees?: { email?: string; resource?: boolean; responseStatus?: string }[];
    conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
};

type GoogleError = { error?: { message?: string; errors?: { reason?: string }[] } };

/** A message a user can act on, from Google's error. */
export function calendarErrorMessage(status: number, body: GoogleError) {
    const message = body.error?.message ?? "";
    const reason = body.error?.errors?.[0]?.reason ?? "";
    if (status === 401) return "Google access expired. Open the step and connect Google again.";
    if (reason === "accessNotConfigured" || /has not been used in project|is disabled/i.test(message)) {
        return "The Google Calendar API is turned off for this app. Turn it on in Google Cloud Console, under APIs & Services.";
    }
    if (reason === "insufficientPermissions" || /insufficient (authentication scopes|permission)/i.test(message)) {
        return "Google was not allowed to use your calendar. Open the step, connect Google again and tick the calendar boxes.";
    }
    if (reason === "forbiddenForNonOrganizer") return "Only the person who organised this event can change that.";
    if (reason === "requiredAccessLevel") return "This Google account can see that calendar but not change it.";
    if (status === 404) return "Google Calendar could not find that event or calendar. Check the id or link, and which calendar is chosen.";
    return message ? `Google Calendar: ${message}` : `Google Calendar answered with error ${status}.`;
}

/**
 * Calls Calendar. When it is busy or unreachable the step is tried again: a new event carries an id
 * chosen beforehand, and changing or deleting twice ends the same way, so nothing is done twice.
 * Statuses in `expect` are handed back to the caller.
 */
async function call(token: string, path: string, init: RequestInit = {}, expect: number[] = []) {
    const response = await fetch(`${API}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, ...init.headers },
        signal: AbortSignal.timeout(30_000),
    }).catch((error: unknown) => {
        throw new Error(error instanceof Error && error.name === "TimeoutError" ? "Google Calendar took too long to answer." : "Could not reach Google Calendar.");
    });
    if (response.ok || expect.includes(response.status)) return response;
    const body = await response.json().catch(() => ({})) as GoogleError;
    const message = calendarErrorMessage(response.status, body);
    const busy = response.status === 429 || response.status >= 500 || /rateLimitExceeded|quotaExceeded/i.test(body.error?.errors?.[0]?.reason ?? "");
    if (busy) throw new Error(message);
    throw new NonRetriableError(message);
}

const eventsPath = (calendarId: string, eventId?: string) =>
    `/calendars/${encodeURIComponent(calendarId)}/events${eventId ? `/${encodeURIComponent(eventId)}` : ""}`;
const changeQuery = (notify: boolean) => `?conferenceDataVersion=1&sendUpdates=${notify ? "all" : "none"}`;
const jsonBody = (body: unknown) => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const meetRequest = (requestId: string) => ({ createRequest: { requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } });
/** Google's end date is the day after the last one. */
const times = (span: EventSpan, zone: string) => span.allDay
    ? { start: { date: span.first }, end: { date: addDays(span.last, 1) } }
    : { start: { dateTime: rfc3339(span.from, zone), timeZone: zone }, end: { dateTime: rfc3339(span.to, zone), timeZone: zone } };

/** An event as later steps see it, with times in the step's zone. For whole days `end` is the last day. */
export function describeEvent(event: GoogleEvent, zone: string) {
    const allDay = !!event.start?.date;
    const moment = (value?: { dateTime?: string }) => value?.dateTime ? rfc3339(Date.parse(value.dateTime), zone) : "";
    const first = event.start?.date ?? "";
    return {
        id: event.id,
        title: event.summary || "(no title)",
        start: allDay ? first : moment(event.start),
        end: allDay ? (event.end?.date ? addDays(event.end.date, -1) : first) : moment(event.end),
        allDay,
        location: event.location ?? "",
        description: event.description ?? "",
        link: event.htmlLink ?? "",
        meetLink: event.hangoutLink ?? event.conferenceData?.entryPoints?.find((point) => point.entryPointType === "video")?.uri ?? "",
        guests: (event.attendees ?? []).flatMap((guest) => guest.email && !guest.resource ? [guest.email] : []),
        organizer: event.organizer?.email ?? "",
    };
}
export type CalendarEvent = ReturnType<typeof describeEvent>;

/** One line per event: "Tue 15 Dec, 15:00–15:30: Standup (Room 1)". */
export function agendaOf(events: CalendarEvent[], zone: string) {
    if (!events.length) return "No events.";
    const dayName = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
    const day = (date: string) => dayName.format(new Date(`${date}T12:00:00Z`));
    const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone });
    return events.map((event) => {
        let when: string;
        if (event.allDay) {
            when = event.end === event.start ? `${day(event.start)}, all day` : `${day(event.start)} to ${day(event.end)}`;
        } else {
            const from = Date.parse(event.start);
            const to = Date.parse(event.end);
            const last = dateOf(to, zone);
            when = `${day(dateOf(from, zone))}, ${clock.format(from)}–${dateOf(from, zone) === last ? "" : `${day(last)}, `}${clock.format(to)}`;
        }
        return `${when}: ${event.title}${event.location ? ` (${event.location})` : ""}`;
    }).join("\n");
}

export type CalendarChoice = { id: string; name: string; primary: boolean; canEdit: boolean };

/** The account's calendars, its own first. */
export async function listCalendars(token: string): Promise<CalendarChoice[]> {
    const fields = encodeURIComponent("items(id,summary,summaryOverride,primary,accessRole)");
    const response = await call(token, `/users/me/calendarList?maxResults=250&fields=${fields}`);
    const body = await response.json() as { items?: { id: string; summary?: string; summaryOverride?: string; primary?: boolean; accessRole?: string }[] };
    return (body.items ?? [])
        .map((item) => ({ id: item.id, name: item.summaryOverride ?? item.summary ?? item.id, primary: !!item.primary, canEdit: item.accessRole === "owner" || item.accessRole === "writer" }))
        .sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name));
}

async function getEvent(token: string, calendarId: string, eventId: string) {
    const response = await call(token, eventsPath(calendarId, eventId));
    return await response.json() as GoogleEvent;
}

type Change = { calendarId: string; zone: string; location: string; description: string; guests: string[]; notify: boolean; meet: boolean };
/** `recurrence`: how it repeats, as in "RRULE:FREQ=WEEKLY;BYDAY=MO". Steps of a workflow don't use it; quests do. */
type Repeats = { recurrence?: string[] };
type NewEvent = Change & Repeats & { operation: "create"; title: string; span: EventSpan };
type EventChange = Change & Repeats & { operation: "update"; eventId: string; title: string; start: When | null; end: When | null };
type Search = { operation: "find"; calendarId: string; zone: string; timeMin: number; timeMax: number; search: string; limit: number };
type Removal = { operation: "delete"; calendarId: string; eventId: string; notify: boolean };

export type CalendarRequest = NewEvent | EventChange | Search | Removal;

export async function findEvents(token: string, input: Omit<Search, "operation">) {
    const found: GoogleEvent[] = [];
    let pageToken = "";
    // Google may answer with short or empty pages even when more events match.
    for (let page = 0; page < 10 && found.length < input.limit; page += 1) {
        const query = new URLSearchParams({
            singleEvents: "true",
            orderBy: "startTime",
            timeZone: input.zone,
            timeMin: rfc3339(input.timeMin, input.zone),
            timeMax: rfc3339(input.timeMax, input.zone),
            maxResults: String(input.limit),
            ...(input.search ? { q: input.search } : {}),
            ...(pageToken ? { pageToken } : {}),
        });
        const response = await call(token, `${eventsPath(input.calendarId)}?${query}`);
        const body = await response.json() as { items?: GoogleEvent[]; nextPageToken?: string };
        // "Working location" entries (Home, Office) say where someone is, not what is on.
        found.push(...(body.items ?? []).filter((event) => event.eventType !== "workingLocation"));
        pageToken = body.nextPageToken ?? "";
        if (!pageToken) break;
    }
    const events = found.slice(0, input.limit).map((event) => describeEvent(event, input.zone));
    return { events, count: events.length, agenda: agendaOf(events, input.zone) };
}

/** Google makes a Meet link on the side, so now and then its first answer does not have it yet. */
async function withMeetLink(token: string, calendarId: string, answered: GoogleEvent, zone: string) {
    const event = describeEvent(answered, zone);
    if (event.meetLink) return event;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return describeEvent(await getEvent(token, calendarId, event.id), zone);
}

/** `eventId` is chosen before the first try, so trying again cannot make a second event. */
export async function createEvent(token: string, input: Omit<NewEvent, "operation"> & { eventId: string }) {
    const body = {
        id: input.eventId,
        summary: input.title,
        ...times(input.span, input.zone),
        ...(input.location ? { location: input.location } : {}),
        ...(input.description ? { description: input.description } : {}),
        ...(input.recurrence?.length ? { recurrence: input.recurrence } : {}),
        ...(input.guests.length ? { attendees: input.guests.map((email) => ({ email })) } : {}),
        ...(input.meet ? { conferenceData: meetRequest(input.eventId) } : {}),
    };
    const response = await call(token, `${eventsPath(input.calendarId)}${changeQuery(input.notify)}`, { method: "POST", ...jsonBody(body) }, [409]);
    // 409: an earlier try made it and the answer was lost.
    if (response.status === 409) return describeEvent(await getEvent(token, input.calendarId, input.eventId), input.zone);
    const made = await response.json() as GoogleEvent;
    return input.meet ? withMeetLink(token, input.calendarId, made, input.zone) : describeEvent(made, input.zone);
}

/** Where an event moves to when only some of its times are given: it keeps its length. */
export function movedSpan(current: GoogleEvent, start: When | null, end: When | null): EventSpan | { error: string } {
    const wasAllDay = !!current.start?.date;
    if (!start) {
        if (end?.allDay !== wasAllDay) return { error: wasAllDay ? "This event lasts whole days, so the new end must be a date." : "This event has a time, so the new end needs a time too." };
        start = wasAllDay ? { allDay: true, date: current.start!.date! } : { allDay: false, at: Date.parse(current.start!.dateTime!) };
    }
    if (start.allDay) {
        const days = wasAllDay ? (Date.parse(current.end!.date!) - Date.parse(current.start!.date!)) / 86_400_000 : 1;
        return eventSpan(start, end ?? { allDay: true, date: addDays(start.date, days - 1) }, 0);
    }
    const minutes = wasAllDay ? 0 : (Date.parse(current.end!.dateTime!) - Date.parse(current.start!.dateTime!)) / 60_000;
    return eventSpan(start, end, minutes || 30);
}

export async function updateEvent(token: string, input: Omit<EventChange, "operation">) {
    const current = await getEvent(token, input.calendarId, input.eventId);
    if (current.status === "cancelled") throw new NonRetriableError("That event has been deleted.");

    const patch: Record<string, unknown> = {
        ...(input.title ? { summary: input.title } : {}),
        ...(input.location ? { location: input.location } : {}),
        ...(input.description ? { description: input.description } : {}),
        ...(input.recurrence ? { recurrence: input.recurrence } : {}),
    };
    if (input.start || input.end) {
        const span = movedSpan(current, input.start, input.end);
        if ("error" in span) throw new NonRetriableError(span.error);
        const moved = times(span, input.zone);
        // PATCH merges, so the other kind of time is cleared when an event becomes a whole day, or stops being one.
        patch.start = { date: null, dateTime: null, timeZone: null, ...moved.start };
        patch.end = { date: null, dateTime: null, timeZone: null, ...moved.end };
    }
    const invited = new Set((current.attendees ?? []).map((guest) => guest.email?.toLowerCase()));
    const added = input.guests.filter((email) => !invited.has(email.toLowerCase()));
    if (added.length) patch.attendees = [...(current.attendees ?? []), ...added.map((email) => ({ email }))];
    if (input.meet && !current.hangoutLink && !current.conferenceData) patch.conferenceData = meetRequest(`${input.eventId}-meet`);

    if (!Object.keys(patch).length) return describeEvent(current, input.zone);
    const response = await call(token, `${eventsPath(input.calendarId, input.eventId)}${changeQuery(input.notify)}`, { method: "PATCH", ...jsonBody(patch) });
    const changed = await response.json() as GoogleEvent;
    return patch.conferenceData ? withMeetLink(token, input.calendarId, changed, input.zone) : describeEvent(changed, input.zone);
}

export async function deleteEvent(token: string, input: Omit<Removal, "operation">) {
    const response = await call(token, `${eventsPath(input.calendarId, input.eventId)}?sendUpdates=${input.notify ? "all" : "none"}`, { method: "DELETE" }, [410]);
    // 410: it was already gone, perhaps because an earlier try removed it.
    return { id: input.eventId, deleted: true, alreadyDeleted: response.status === 410 };
}

export function runCalendarOperation(token: string, request: CalendarRequest, newEventId = "") {
    switch (request.operation) {
        case "find": return findEvents(token, request);
        case "create": return createEvent(token, { ...request, eventId: newEventId });
        case "update": return updateEvent(token, request);
        case "delete": return deleteEvent(token, request);
    }
}
