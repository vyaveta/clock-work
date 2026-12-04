"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getSheetsAccessToken } from "@/features/executions/components/google-sheets/access-token";
import { parseSpreadsheetId } from "@/features/executions/components/google-sheets/sheets-api";

/** Row 1 of the tab, for the column pickers. Uses only the signed in user's Google account. */
export async function getSheetColumns(spreadsheet: string, sheetName: string): Promise<{ columns: string[]; error?: string }> {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return { columns: [], error: "Sign in again." };
    const id = parseSpreadsheetId(spreadsheet);
    if (!id || !sheetName.trim()) return { columns: [], error: "Enter the spreadsheet URL and tab name first." };
    try {
        const range = encodeURIComponent(`'${sheetName.trim().replace(/'/g, "''")}'!1:1`);
        const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}/values/${range}`, {
            headers: { Authorization: `Bearer ${await getSheetsAccessToken(session.user.id)}` },
        });
        const body = await response.json() as { values?: unknown[][]; error?: { message?: string } };
        if (!response.ok) return { columns: [], error: body.error?.message ?? "Could not read the sheet." };
        const columns = (body.values?.[0] ?? []).map(String).filter(Boolean);
        return columns.length ? { columns } : { columns, error: "Row 1 is empty. Add column names there first." };
    } catch (error) {
        return { columns: [], error: error instanceof Error ? error.message : "Could not read the sheet." };
    }
}
