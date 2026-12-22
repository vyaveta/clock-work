/**
 * A stand-in for the parts of the Sheets API the app's writers use, for tests only. No network. Like Google's, it
 * refuses to write outside a tab's rows and columns, applies a batch of changes only if all of them work, and `append`
 * writes under the block of data it finds, from that block's first column.
 */
import assert from "node:assert/strict";

type Tab = { sheetId: number; title: string; rowCount: number; columnCount: number; cells: unknown[][] };

type Change = {
    addSheet?: { properties: { title: string } };
    appendDimension?: { sheetId: number; dimension: "ROWS" | "COLUMNS"; length: number };
    insertDimension?: { range: { sheetId: number; dimension: string; startIndex: number; endIndex: number }; inheritFromBefore: boolean };
    updateCells?: { start: { sheetId: number; rowIndex: number; columnIndex: number }; rows: { values: { userEnteredValue?: Record<string, unknown> }[] }[]; fields: string };
};

/** A row holding one value, in the given column (A is 0). */
export const only = (column: number, value: string) => [...Array<string>(column).fill(""), value];

const filled = (row: unknown[] | undefined) => !!row?.some((cell) => String(cell ?? "") !== "");
const columnIndex = (letters: string) => [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;

/** A spreadsheet with the ID "sheet-id" and one tab, or no tab at all for `null`. */
export function fakeSheets(start: { rows?: unknown[][]; rowCount?: number; columnCount?: number; title?: string } | null = {}) {
    let tabs: Tab[] = start
        ? [{ sheetId: 7, title: start.title ?? "Jobs", rowCount: start.rowCount ?? 1000, columnCount: start.columnCount ?? 26, cells: structuredClone(start.rows ?? []) }]
        : [];
    /** The path of every request that changes something, in order. */
    const changes: string[] = [];

    const set = (tab: Tab, row: number, column: number, value: unknown) => {
        if (row >= tab.rowCount || column >= tab.columnCount) throw new Error("Range exceeds grid limits.");
        while (tab.cells.length <= row) tab.cells.push([]);
        while (tab.cells[row].length < column) tab.cells[row].push("");
        tab.cells[row][column] = value;
    };
    const insert = (tab: Tab, at: number, count: number) => {
        while (tab.cells.length < at) tab.cells.push([]);
        tab.cells.splice(at, 0, ...Array.from({ length: count }, () => []));
        tab.rowCount += count;
    };
    /** As the API sends them: text, without empty cells at the end of a row or empty rows at the end of the tab. */
    const values = (tab: Tab) => {
        const rows = tab.cells.map((row) => Array.from(row, (cell) => (typeof cell === "boolean" ? String(cell).toUpperCase() : String(cell ?? ""))));
        const trimmed = rows.map((row) => row.slice(0, row.findLastIndex(Boolean) + 1));
        return trimmed.slice(0, trimmed.findLastIndex((row) => row.length) + 1);
    };
    /** `'Jobs'`, `'Jobs'!1:1` or `'Jobs'!C5` */
    const find = (range: string) => {
        const [, title, a1] = /^'(.*?)'(?:!(.+))?$/.exec(range) ?? [];
        return { tab: tabs.find((tab) => tab.title === title), a1 };
    };

    const change = (next: Tab[], step: Change) => {
        const byId = (id: number) => next.find((tab) => tab.sheetId === id) ?? assert.fail(`No tab ${id}`);
        if (step.addSheet) next.push({ sheetId: 7, title: step.addSheet.properties.title, rowCount: 1000, columnCount: 26, cells: [] });
        else if (step.appendDimension) {
            const { sheetId, dimension, length } = step.appendDimension;
            assert.ok(length > 0);
            byId(sheetId)[dimension === "ROWS" ? "rowCount" : "columnCount"] += length;
        } else if (step.insertDimension) {
            const { range: { sheetId, dimension, startIndex, endIndex }, inheritFromBefore } = step.insertDimension;
            const tab = byId(sheetId);
            assert.ok(dimension === "ROWS" && startIndex < tab.rowCount && endIndex > startIndex && !(inheritFromBefore && startIndex === 0));
            insert(tab, startIndex, endIndex - startIndex);
        } else if (step.updateCells) {
            const { start: from, rows, fields } = step.updateCells;
            assert.equal(fields, "userEnteredValue");
            rows.forEach((row, r) => row.values.forEach(({ userEnteredValue }, c) => {
                const [[kind, value] = ["stringValue", ""]] = Object.entries(userEnteredValue ?? {});
                // Never a formula: it would run whatever a web page or a form wrote.
                assert.ok(["stringValue", "numberValue", "boolValue"].includes(kind), `Wrote a ${kind}`);
                set(byId(from.sheetId), from.rowIndex + r, from.columnIndex + c, value);
            }));
        } else assert.fail(`Unexpected change: ${JSON.stringify(step)}`);
    };

    /** Google's `append`: under the block of data holding the cell (or the last one), from its first column. */
    const append = (tab: Tab, a1: string | undefined, rows: unknown[][]) => {
        const cell = /^([A-Z]+)(\d+)$/.exec(a1 ?? "");
        let row = cell ? Number(cell[2]) - 1 : tab.cells.findLastIndex(filled);
        let column = cell ? columnIndex(cell[1]) : 0;
        if (filled(tab.cells[row])) {
            let top = row;
            while (top > 0 && filled(tab.cells[top - 1])) top--;
            while (filled(tab.cells[row + 1])) row++;
            column = Math.min(...tab.cells.slice(top, row + 1).map((cells) => cells.findIndex((value) => String(value ?? "") !== "")).filter((index) => index >= 0));
            row++;
        } else row = Math.max(row, 0);
        insert(tab, row, rows.length);
        rows.forEach((cells, r) => cells.forEach((value, c) => value !== null && set(tab, row + r, column + c, value)));
        return `'${tab.title}'!R${row + 1}C${column + 1}`;
    };

    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    const fetcher = (async (input: string | URL, init?: RequestInit) => {
        const path = decodeURIComponent(new URL(String(input)).pathname).replace("/v4/spreadsheets/sheet-id", "");
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        if (!body && path === "") {
            return reply({ sheets: tabs.map(({ sheetId, title, rowCount, columnCount }) => ({ properties: { sheetId, title, gridProperties: { rowCount, columnCount } } })) });
        }
        if (!body && path.startsWith("/values/")) {
            const { tab, a1 } = find(path.slice(8));
            if (!tab) return reply({ error: { message: `Unable to parse range: ${path.slice(8)}` } }, 400);
            assert.ok(a1 === undefined || a1 === "1:1", `Unexpected range: ${a1}`);
            return reply({ values: a1 ? values(tab).slice(0, 1) : values(tab) });
        }
        if (!body) return assert.fail(`Unexpected request: ${path}`);
        changes.push(path);
        const before = tabs;
        try {
            tabs = structuredClone(before);
            if (path === ":batchUpdate") for (const step of body.requests as Change[]) change(tabs, step);
            else if (path === "/values:batchUpdate") {
                for (const { range, values: rows } of body.data as { range: string; values: unknown[][] }[]) {
                    const { tab, a1 } = find(range);
                    const [, letters, number] = /^([A-Z]+)(\d+)$/.exec(a1 ?? "") ?? assert.fail(`Unexpected range: ${range}`);
                    set(tab!, Number(number) - 1, columnIndex(letters), rows[0][0]);
                }
            } else if (path.endsWith(":append")) {
                const { tab, a1 } = find(path.slice(8, -7));
                return reply({ updates: { updatedRange: append(tab!, a1, body.values) } });
            } else assert.fail(`Unexpected request: ${path}`);
            return reply({});
        } catch (error) {
            tabs = before;
            if (error instanceof assert.AssertionError) throw error;
            return reply({ error: { message: (error as Error).message } }, 400);
        }
    }) as typeof fetch;

    return {
        fetcher,
        changes,
        tab: () => tabs[0],
        /** The tab's rows as the API gives them. */
        rows: () => values(tabs[0]),
    };
}
