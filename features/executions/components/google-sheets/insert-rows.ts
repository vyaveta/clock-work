/**
 * Adds rows to a tab where this code chooses, for the job tracker, the Apify step and the Google Sheets step.
 *
 * Google's `append`, given only a tab name, picks the place itself: it looks over the whole tab for blocks of data and
 * writes after the last one, from that block's first column. One leftover cell was enough to send rows hundreds of rows
 * down, or columns to the right. Here new rows are made right below the table and filled in the same request, which
 * Google applies as a whole: two runs at once cannot write over each other, and whatever is further down moves down.
 */

/** What a cell can be given. null or "" leaves it empty. */
export type SheetCell = string | number | boolean | null;

type Call = <T>(url: string, body?: unknown) => Promise<T>;
type TabProperties = { sheetId?: number; title: string; gridProperties?: { rowCount?: number; columnCount?: number } };

const filled = (value: unknown) => String(value ?? "").trim() !== "";

/** The columns with a name in row 1: together they are the table. */
export const tableColumns = (header: unknown[]) => header.flatMap((name, index) => (filled(name) ? [index] : []));

/** The last row (counted from 1) with something in one of `columns`; 1, the row of names, when there is none. */
export function lastTableRow(values: unknown[][], columns: number[]) {
    const index = values.findLastIndex((row, at) => at > 0 && columns.some((column) => filled(row[column])));
    return index < 0 ? 1 : index + 1;
}

/**
 * Where to point `append` so that it writes right under row `after`: a filled cell, in the first column of the block of
 * rows that ends there. It writes from that column, so the row sent has to start there too. When the block starts to the
 * right of a column being written (a sparse block cut off by an empty row), the block under the names is used instead.
 */
export function appendAnchor(values: unknown[][], after: number, written: number[]) {
    const cellOf = (top: number, end: number) => {
        const block = values.slice(top, end);
        const column = Math.min(...block.map((row) => row.findIndex(filled)).filter((index) => index >= 0));
        return { row: top + block.findLastIndex((row) => filled(row[column])) + 1, column };
    };
    let top = after - 1;
    while (top > 0 && values[top - 1].some(filled)) top--;
    const last = cellOf(top, after);
    if (written.every((index) => index >= last.column)) return last;
    const gap = values.findIndex((row) => !row.some(filled));
    return cellOf(0, gap < 0 ? values.length : gap);
}

// A string is stored as it is, so text from a web page or a form cannot run as a formula.
const cellData = (value: SheetCell) => {
    if (typeof value === "number") return { userEnteredValue: { numberValue: value } };
    if (typeof value === "boolean") return { userEnteredValue: { boolValue: value } };
    return value ? { userEnteredValue: { stringValue: value } } : {};
};

export async function insertRows(
    { call, spreadsheetId, sheetName }: { call: Call; spreadsheetId: string; sheetName: string },
    { after, rows, names = [], namesFrom = 0 }: {
        /** The new rows go below this row, counted from 1. */
        after: number;
        rows: SheetCell[][];
        /** Names to write into row 1, from column `namesFrom`. */
        names?: string[];
        namesFrom?: number;
    },
) {
    if (!rows.length && !names.length) return;
    const book = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`;
    const { sheets = [] } = await call<{ sheets?: Array<{ properties: TabProperties }> }>(`${book}?fields=sheets.properties`);
    const tab = sheets.find(({ properties }) => properties.title.toLowerCase() === sheetName.toLowerCase())?.properties;
    if (!tab) throw new Error(`The spreadsheet has no tab named "${sheetName}".`);
    const sheetId = tab.sheetId ?? 0;
    const rowCount = tab.gridProperties?.rowCount ?? 0;
    const columnCount = tab.gridProperties?.columnCount ?? 0;

    const put = (rowIndex: number, columnIndex: number, values: SheetCell[][]) => ({
        updateCells: { start: { sheetId, rowIndex, columnIndex }, rows: values.map((row) => ({ values: row.map(cellData) })), fields: "userEnteredValue" },
    });
    const requests: object[] = [];
    const width = rows.reduce((widest, row) => Math.max(widest, row.length), names.length ? namesFrom + names.length : 0);
    if (width > columnCount) requests.push({ appendDimension: { sheetId, dimension: "COLUMNS", length: width - columnCount } });
    if (rows.length) {
        // Rows are always made before they are filled. Google inserts only above an existing row, so when the table
        // reaches the end of the tab one is added first.
        if (after >= rowCount) requests.push({ appendDimension: { sheetId, dimension: "ROWS", length: after + 1 - rowCount } });
        requests.push({ insertDimension: { range: { sheetId, dimension: "ROWS", startIndex: after, endIndex: after + rows.length }, inheritFromBefore: after > 1 } });
    }
    if (names.length) requests.push(put(0, namesFrom, [names]));
    if (rows.length) requests.push(put(after, 0, rows));
    await call(`${book}:batchUpdate`, { requests });
}
