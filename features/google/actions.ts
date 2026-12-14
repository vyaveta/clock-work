"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import { getSheetsAccessToken } from "@/features/executions/components/google-sheets/access-token";
import { parseSpreadsheetId } from "@/features/executions/components/google-sheets/sheets-api";
import { CALENDAR_SCOPE, DRIVE_SCOPE, GMAIL_READ_SCOPE, GMAIL_SEND_SCOPE, SHEETS_SCOPE } from "@/features/executions/components/google-sheets/scope";
import { emailFromIdToken } from "./id-token";

export type GoogleAccess = {
    signedIn: boolean;
    /** A Google account is linked to this user. */
    linked: boolean;
    /** The linked account's address, when Google shared it. */
    email: string | null;
    sheets: boolean;
    gmail: boolean;
    /** Reading incoming mail, for the Gmail trigger. */
    gmailRead: boolean;
    drive: boolean;
    calendar: boolean;
    /** Google gave ongoing access, so runs work while the user is away. */
    offline: boolean;
};

/** What the signed in user's Google connection allows. Only ever describes their own account. */
export async function getGoogleAccess(): Promise<GoogleAccess> {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return { signedIn: false, linked: false, email: null, sheets: false, gmail: false, gmailRead: false, drive: false, calendar: false, offline: false };
    const accounts = await prisma.account.findMany({
        where: { userId: session.user.id, providerId: "google" },
        select: { scope: true, refreshToken: true, idToken: true },
        orderBy: { updatedAt: "desc" },
    });
    const scopes = (account: (typeof accounts)[number]) => account.scope?.split(/[ ,]+/) ?? [];
    const usable = accounts.filter((account) => account.refreshToken);
    return {
        signedIn: true,
        linked: accounts.length > 0,
        email: accounts.map((account) => emailFromIdToken(account.idToken)).find(Boolean) ?? null,
        sheets: usable.some((account) => scopes(account).includes(SHEETS_SCOPE)),
        gmail: usable.some((account) => scopes(account).includes(GMAIL_SEND_SCOPE)),
        gmailRead: usable.some((account) => scopes(account).includes(GMAIL_READ_SCOPE)),
        drive: usable.some((account) => scopes(account).includes(DRIVE_SCOPE)),
        calendar: usable.some((account) => scopes(account).includes(CALENDAR_SCOPE)),
        offline: usable.length > 0,
    };
}

export type SpreadsheetInfo = {
    title?: string;
    tabs: string[];
    /** Row 1 of `sheetName`, when that tab exists. */
    columns: string[];
    /** The tab exists in the spreadsheet. */
    tabFound: boolean;
    /** The tab a pasted link points at (its #gid=…), if any. */
    linkedTab?: string;
    error?: string;
};

type GoogleError = { error?: { message?: string; status?: string } };

const friendly = (status: number, body: GoogleError) => {
    if (status === 404) return "Google could not find this spreadsheet. Check the link.";
    if (status === 403) return "Your Google account cannot open this spreadsheet. Share it with that account, or reconnect Google.";
    return body.error?.message ?? "Could not read the spreadsheet.";
};

/** The spreadsheet's title, its tabs and the column names in row 1 of one tab. Uses only the signed in user's Google account. */
export async function getSpreadsheetInfo(spreadsheet: string, sheetName = ""): Promise<SpreadsheetInfo> {
    const empty = { tabs: [], columns: [], tabFound: false };
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return { ...empty, error: "Sign in again." };
    const id = parseSpreadsheetId(spreadsheet);
    if (!id) return { ...empty, error: "That is not a Google Sheets link." };

    let token: string;
    try {
        token = await getSheetsAccessToken(session.user.id);
    } catch (error) {
        return { ...empty, error: /refresh/i.test(error instanceof Error ? error.message : "") ? "Google access expired. Press Reconnect above." : "Connect Google above to see this spreadsheet." };
    }

    try {
        const call = async <T>(url: string) => {
            const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
            const body = await response.json().catch(() => ({})) as T & GoogleError;
            if (!response.ok) throw new Error(friendly(response.status, body));
            return body;
        };
        const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}`;
        const meta = await call<{ properties?: { title?: string }; sheets?: { properties?: { title?: string; sheetId?: number } }[] }>(
            `${base}?fields=${encodeURIComponent("properties.title,sheets.properties(title,sheetId)")}`,
        );
        const tabs = (meta.sheets ?? []).map((sheet) => sheet.properties?.title ?? "").filter(Boolean);
        const gid = spreadsheet.match(/[#&?]gid=(d+)/)?.[1];
        const linkedTab = gid ? meta.sheets?.find((sheet) => String(sheet.properties?.sheetId) === gid)?.properties?.title : undefined;
        const tab = tabs.find((item) => item.toLowerCase() === sheetName.trim().toLowerCase());
        let columns: string[] = [];
        if (tab) {
            const range = encodeURIComponent(`'${tab.replace(/'/g, "''")}'!1:1`);
            const values = await call<{ values?: unknown[][] }>(`${base}/values/${range}`);
            columns = (values.values?.[0] ?? []).map((cell) => String(cell).trim()).filter(Boolean);
        }
        return { title: meta.properties?.title, tabs, columns, tabFound: !!tab, linkedTab };
    } catch (error) {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        return { ...empty, error: timedOut ? "Google took too long to answer. Try again." : error instanceof Error && error.message ? error.message : "Could not read the spreadsheet." };
    }
}
