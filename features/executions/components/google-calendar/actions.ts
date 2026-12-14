"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getGoogleAccessToken } from "@/features/google/access-token";
import { CALENDAR_LIST_SCOPE } from "../google-sheets/scope";
import { listCalendars, type CalendarChoice } from "./calendar-api";

const CONNECT = "Connect Google above to choose another calendar.";

/** The signed in user's own calendars, for the step's settings. */
export async function listMyCalendars(): Promise<{ calendars?: CalendarChoice[]; error?: string }> {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return { error: "Sign in again." };
    try {
        const token = await getGoogleAccessToken(session.user.id, CALENDAR_LIST_SCOPE, CONNECT);
        return { calendars: await listCalendars(token) };
    } catch (error) {
        return { error: error instanceof Error && error.message ? error.message : "Could not reach Google Calendar." };
    }
}
