import "server-only";
import { insertRows, lastTableRow, tableColumns } from "../google-sheets/insert-rows";
import { MAX_SHEET_COLUMNS } from "./config";

/**
 * Adds scraped items to a Google Sheet in one go: the first row of the tab names the columns, every item becomes a row.
 * Values are written as they are (RAW), so text that starts with "=" stays text and can never run as a formula.
 * Written up in documentation/ASSETS_AND_APIFY_NODES.md.
 */

const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";
/** A cell holds up to 50,000 characters. */
const CELL_LIMIT = 49_000;
/** Rows per request, so a long list is not one huge request. */
const CHUNK = 500;

export type SheetSaveRequest = {
    accessToken: string;
    spreadsheetId: string;
    sheetName: string;
    items: Record<string, unknown>[];
    /** The fields to write. Empty: the fields that hold plain values. */
    columns: string[];
    /** Skip an item when this field's column already holds its value. Empty: add everything. */
    uniqueBy: string;
};

export type SheetSaveResult = {
    added: number;
    /** Items left out because the sheet already had them. */
    skipped: number;
    /** The tab was empty, so its first row was written too. */
    wroteHeader: boolean;
    /** The tab did not exist, so it was made. */
    createdTab: boolean;
    columns: string[];
    /** Fields of the items that have no column in the sheet, so they were not saved. */
    leftOut: string[];
};

/** A value as a cell: numbers and yes/no stay as they are, lists and objects become JSON text. */
export function cellOf(value: unknown): string | number | boolean {
    if (value === null || value === undefined) return "";
    if (typeof value === "number") return Number.isFinite(value) ? value : "";
    if (typeof value === "boolean") return value;
    let text: string;
    if (typeof value === "string") text = value;
    else {
        try {
            text = JSON.stringify(value) ?? "";
        } catch {
            text = String(value);
        }
    }
    return text.length > CELL_LIMIT ? `${text.slice(0, CELL_LIMIT)}…` : text;
}

/** The fields that hold a plain value (text, number, yes/no) in at least one item, in the order they first appear. */
export function plainFields(items: Record<string, unknown>[], max = MAX_SHEET_COLUMNS): string[] {
    const found = new Set<string>();
    for (const item of items) {
        for (const [key, value] of Object.entries(item)) {
            if (found.size >= max) return [...found];
            if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") found.add(key);
        }
    }
    return [...found];
}

/** What Google answered when it refused. */
class SheetsCallError extends Error {
    constructor(readonly status: number, readonly detail: string) {
        super(detail || `Google Sheets answered ${status}.`);
    }
}

/** Why Google refused, in words for the person who set the step up. */
function explain(error: SheetsCallError, sheetName: string) {
    if (error.status === 401) return "Google no longer accepts the connected account. Connect Google again on the Google Sheets step or under Credentials.";
    if (error.status === 403 || error.status === 404) return "Google did not let Clock Work open that spreadsheet. Check the link, and that the connected Google account can edit it.";
    if (error.status === 400 && /unable to parse range/i.test(error.detail)) return `The tab "${sheetName}" was not found in that spreadsheet. Check the tab's name.`;
    if (error.status === 429) return "Google says to slow down: too many requests. Run the workflow again in a minute.";
    return error.detail || `Google Sheets answered ${error.status}.`;
}

/** Google's way of saying the tab is not there. */
const isMissingTab = (error: unknown): error is SheetsCallError =>
    error instanceof SheetsCallError && error.status === 400 && /unable to parse range/i.test(error.detail);

type SheetTarget = Pick<SheetSaveRequest, "accessToken" | "spreadsheetId" | "sheetName">;

function client(request: SheetTarget, fetcher: typeof fetch) {
    const sheet = `'${request.sheetName.replace(/'/g, "''")}'`;
    const book = `${SHEETS}/${encodeURIComponent(request.spreadsheetId)}`;
    const base = `${book}/values`;

    const call = async <T>(url: string, body?: unknown): Promise<T> => {
        const response = await fetcher(url, {
            method: body ? "POST" : "GET",
            headers: { Authorization: `Bearer ${request.accessToken}`, "Content-Type": "application/json" },
            body: body ? JSON.stringify(body) : undefined,
            signal: AbortSignal.timeout(60_000),
        });
        const result = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
        if (!response.ok) throw new SheetsCallError(response.status, result.error?.message ?? "");
        return result as T;
    };
    const getValues = async (range: string) => (await call<{ values?: unknown[][] }>(`${base}/${encodeURIComponent(range)}`)).values ?? [];
    return { sheet, book, base, call, getValues };
}

/**
 * Opens the first row of the tab, to know before anything is run that the spreadsheet can be reached.
 * A tab that is not there yet is fine: it is made when the rows go in.
 */
export async function checkSheet(request: SheetTarget, fetcher: typeof fetch = fetch): Promise<void> {
    const { sheet, getValues } = client(request, fetcher);
    try {
        await getValues(`${sheet}!1:1`);
    } catch (error) {
        if (isMissingTab(error)) return;
        if (error instanceof SheetsCallError) throw new Error(explain(error, request.sheetName));
        throw error;
    }
}

export async function saveItemsToSheet(request: SheetSaveRequest, fetcher: typeof fetch = fetch): Promise<SheetSaveResult> {
    try {
        return await save(request, fetcher);
    } catch (error) {
        if (error instanceof SheetsCallError) throw new Error(explain(error, request.sheetName));
        throw error;
    }
}

async function save(request: SheetSaveRequest, fetcher: typeof fetch): Promise<SheetSaveResult> {
    const { sheet, book, call, getValues } = client(request, fetcher);

    // A tab that is not there yet is made, like the job tracker does.
    let createdTab = false;
    let values: unknown[][];
    try {
        values = await getValues(sheet);
    } catch (error) {
        if (!isMissingTab(error)) throw error;
        await call(`${book}:batchUpdate`, { requests: [{ addSheet: { properties: { title: request.sheetName } } }] });
        createdTab = true;
        values = [];
    }

    const header = (values[0] ?? []).map((cell) => String(cell ?? "").trim());
    const hasHeader = header.some(Boolean);
    const wanted = request.columns.length ? request.columns : plainFields(request.items);

    // With a first row, it decides the columns and their order; without one, the fields do and become the first row.
    const columns: string[] = hasHeader
        ? header.map((name) => (name && (!request.columns.length || request.columns.includes(name)) ? name : ""))
        : wanted;
    if (!columns.some(Boolean)) {
        throw new Error(hasHeader
            ? "None of the columns in row 1 of the sheet match a field of the items. Check the names in row 1, or list the fields under \"Columns\"."
            : "None of the items has a field with a plain value to put in a column. List the fields to write under \"Columns\".");
    }
    const leftOut = hasHeader ? [...new Set(wanted)].filter((name) => !header.includes(name)) : [];

    let items = request.items;
    let skipped = 0;
    if (request.uniqueBy) {
        const at = columns.indexOf(request.uniqueBy);
        if (at < 0) {
            throw new Error(hasHeader
                ? `The sheet has no column named "${request.uniqueBy}" in its first row, so rows that are already there can't be told apart.`
                : `The items have no field called "${request.uniqueBy}" to tell rows apart. Check its name, or leave "Skip rows already in the sheet" empty.`);
        }
        const known = new Set(hasHeader ? values.slice(1).map((row) => String(row[at] ?? "")) : []);
        items = items.filter((item) => {
            const text = String(cellOf(item[request.uniqueBy]));
            // An item without the value can't be judged: it is added.
            if (!text) return true;
            if (known.has(text)) return false;
            known.add(text);
            return true;
        });
        skipped = request.items.length - items.length;
    }

    const rows = items.map((item) => columns.map((name) => (name && Object.hasOwn(item, name) ? cellOf(item[name]) : "")));
    if (!rows.length) return { added: 0, skipped, wroteHeader: false, createdTab, columns: columns.filter(Boolean), leftOut };

    const writeHeader = !hasHeader;
    // Right below the table, not where Google's own `append` would find to put them (see insert-rows.ts).
    const after = hasHeader ? lastTableRow(values, tableColumns(header)) : 1;
    const target = { call, spreadsheetId: request.spreadsheetId, sheetName: request.sheetName };
    for (let start = 0; start < rows.length; start += CHUNK) {
        await insertRows(target, { after: after + start, rows: rows.slice(start, start + CHUNK), names: start === 0 && writeHeader ? columns : [] });
    }
    return { added: rows.length, skipped, wroteHeader: writeHeader, createdTab, columns: columns.filter(Boolean), leftOut };
}
