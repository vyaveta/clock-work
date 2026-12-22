/** Minimal Google Sheets v4 operations. Row 1 of the sheet is treated as the header row. */
import { appendAnchor, insertRows, lastTableRow, tableColumns } from "./insert-rows";

export type SheetsOperation = "read" | "append" | "update" | "append_or_update" | "clear";

export type SheetsRequest = {
    accessToken: string;
    spreadsheetId: string;
    sheetName: string;
    operation: SheetsOperation;
    columns: { column: string; value: string }[];
    matchColumn?: string;
    limit: number;
    /** false stores text as-is; true parses numbers, dates and formulas as if typed. */
    parseValues: boolean;
};

/** Accepts a full spreadsheet URL or a bare ID. */
export const parseSpreadsheetId = (input: string) => {
    const trimmed = input.trim();
    const fromUrl = trimmed.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]+)/)?.[1];
    if (fromUrl) return fromUrl;
    return /^[A-Za-z0-9_-]+$/.test(trimmed) ? trimmed : null;
};

const columnLetter = (index: number): string =>
    (index >= 26 ? columnLetter(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + (index % 26));

export async function runSheetsOperation(request: SheetsRequest, fetcher: typeof fetch = fetch) {
    const { accessToken, spreadsheetId, operation, columns, limit, parseValues } = request;
    const sheet = `'${request.sheetName.replace(/'/g, "''")}'`;
    const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values`;
    const inputOption = parseValues ? "USER_ENTERED" : "RAW";

    const call = async <T>(url: string, body?: unknown, method = body ? "POST" : "GET"): Promise<T> => {
        const response = await fetcher(url, {
            method,
            headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
            body: body ? JSON.stringify(body) : undefined,
        });
        const result = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
        if (!response.ok) throw new Error(result.error?.message || `Google Sheets request failed (${response.status}).`);
        return result as T;
    };
    const getValues = async (range: string) =>
        (await call<{ values?: unknown[][] }>(`${base}/${encodeURIComponent(range)}`)).values ?? [];

    if (operation === "clear") {
        // Row 1 is kept so the other operations still have their headers.
        const result = await call<{ clearedRange?: string }>(`${base}/${encodeURIComponent(`${sheet}!2:10000000`)}:clear`, undefined, "POST");
        return { cleared: true, clearedRange: result.clearedRange };
    }

    if (operation === "read") {
        const [header = [], ...body] = await getValues(sheet);
        const rows = body
            .map((cells, index) => ({
                ...Object.fromEntries(header.map((name, column) => [String(name), cells[column] ?? ""]).filter(([name]) => name)),
                row_number: index + 2,
                empty: cells.every((cell) => cell === ""),
            }))
            .filter((row) => !row.empty)
            .slice(0, limit)
            .map(({ empty: _empty, ...row }) => row);
        return { rows, count: rows.length };
    }

    if (columns.length === 0) throw new Error("Add at least one column to write.");

    // The whole tab: a new row goes below the table, so where the table ends has to be known.
    const values = await getValues(sheet);
    const header = (values[0] ?? []).map(String);
    const indexOf = (name: string) => {
        const index = header.indexOf(name);
        if (index === -1) throw new Error(`Column "${name}" was not found in row 1 of the sheet.`);
        return index;
    };
    const mapped = columns.map(({ column, value }) => ({ index: indexOf(column), value }));

    if (operation !== "append") {
        if (!request.matchColumn) throw new Error("Choose a column to match rows on.");
        const matchIndex = indexOf(request.matchColumn);
        const match = columns.find(({ column }) => column === request.matchColumn)?.value;
        if (!match) throw new Error(`Provide a non-empty value for the match column "${request.matchColumn}".`);

        const found = values.findIndex((cells, index) => index > 0 && String(cells[matchIndex] ?? "") === match);
        if (found !== -1) {
            const rowNumber = found + 1;
            // Write only the mapped cells, leaving formulas in other columns alone.
            await call(`${base}:batchUpdate`, {
                valueInputOption: inputOption,
                data: mapped
                    .filter(({ index }) => index !== matchIndex)
                    .map(({ index, value }) => ({ range: `${sheet}!${columnLetter(index)}${rowNumber}`, values: [[value]] })),
            });
            return { updated: true, appended: false, row_number: rowNumber };
        }
        if (operation === "update") return { updated: false, appended: false, row_number: null };
    }

    // null leaves a cell untouched.
    const row: (string | null)[] = header.map(() => null);
    mapped.forEach(({ index, value }) => { row[index] = value; });
    // Right below the table, not where Google's own `append` would find to put it (see insert-rows.ts).
    const after = lastTableRow(values, tableColumns(header));
    if (!parseValues) {
        await insertRows({ call, spreadsheetId, sheetName: request.sheetName }, { after, rows: [row] });
        return { updated: false, appended: true, updatedRange: `${sheet}!A${after + 1}:${columnLetter(header.length - 1)}${after + 1}` };
    }
    // Only `append` reads typed values (dates, formulas) into new rows, so it is pointed at the table itself.
    const anchor = appendAnchor(values, after, mapped.map(({ index }) => index));
    const at = `${sheet}!${columnLetter(anchor.column)}${anchor.row}`;
    const result = await call<{ updates?: { updatedRange?: string } }>(
        `${base}/${encodeURIComponent(at)}:append?valueInputOption=${inputOption}&insertDataOption=INSERT_ROWS`,
        { values: [row.slice(anchor.column)] },
    );
    return { updated: false, appended: true, updatedRange: result.updates?.updatedRange };
}
