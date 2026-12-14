// Settings of the Google Meet step. A meeting is an event on the owner's own calendar with a Meet link,
// so the checks and the running are the Calendar step's.

import { calendarProblem, toGoogleCalendarData, type GoogleCalendarData } from "../google-calendar/config";

export type GoogleMeetData = {
    variableName: string;
    title: string;
    start: string;
    /** Minutes. */
    length: number;
    /** An IANA zone such as Asia/Kolkata: what typed times mean. */
    timeZone: string;
    /** Email addresses separated by commas. */
    guests: string;
    /** Whether Google emails the guests its own invitation. */
    notify: boolean;
    description: string;
};

/** Saved node data, with defaults for anything missing or unknown. */
export function toGoogleMeetData(data?: Partial<GoogleMeetData> | Record<string, unknown>): GoogleMeetData {
    const { title, start, length, timeZone, guests, notify, description } = toGoogleCalendarData(data);
    const name = (data as Record<string, unknown> | undefined)?.variableName;
    return { variableName: typeof name === "string" ? name : "meet", title, start, length, timeZone, guests, notify, description };
}

/** The calendar event this meeting is. */
export const meetingEvent = (data: GoogleMeetData): GoogleCalendarData =>
    toGoogleCalendarData({ ...data, operation: "create", calendarId: "primary", meet: true });

/** What is missing or wrong before the step can run, if anything. */
export function meetProblem(data: GoogleMeetData): { field: keyof GoogleMeetData; message: string } | null {
    const problem = calendarProblem(meetingEvent(data));
    return problem && { field: problem.field as keyof GoogleMeetData, message: problem.message.replace("the event", "the meeting") };
}

/** The line under the node on the canvas. */
export const describeGoogleMeet = (data: GoogleMeetData) => meetProblem(data) ? "" : `Schedule · ${data.title.trim()}`;

/** What the step hands to later steps, below the result name. */
export const MEET_OUTPUTS: [path: string, description: string][] = [
    ["meetLink", "The Google Meet link"],
    ["start", "When it starts"],
    ["end", "When it ends"],
    ["title", "Its title"],
    ["link", "The event in Google Calendar"],
    ["id", "The event's id, for the Calendar step"],
];
