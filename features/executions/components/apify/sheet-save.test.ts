/** Where the Apify step's items go in the sheet, against a stand-in for the Sheets API. No network. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeSheets, only } from "../google-sheets/fake-sheets";
import { saveItemsToSheet } from "./sheet-save";

function save(sheet: ReturnType<typeof fakeSheets>, items: Record<string, unknown>[], uniqueBy = "") {
    return saveItemsToSheet({ accessToken: "token", spreadsheetId: "sheet-id", sheetName: "Jobs", items, columns: [], uniqueBy }, sheet.fetcher);
}

const item = (n: number) => ({ title: `Job ${n}`, url: `https://example.com/${n}` });

test("an empty tab with leftovers far down gets its names in row 1 and the items from row 2", async () => {
    const sheet = fakeSheets({ rows: [[], ...Array.from({ length: 228 }, () => only(16, "old text"))] });
    assert.equal((await save(sheet, [item(1), item(2)])).wroteHeader, true);
    assert.deepEqual(sheet.rows().slice(0, 3), [["title", "url"], ["Job 1", "https://example.com/1"], ["Job 2", "https://example.com/2"]]);
    assert.equal(sheet.rows().filter((row) => row[16] === "old text").length, 228);
});

test("the next run adds only new items, below the last one, with no second row of names", async () => {
    const sheet = fakeSheets(null);
    await save(sheet, [item(1)], "url");
    const result = await save(sheet, [item(1), item(2)], "url");
    assert.deepEqual({ added: result.added, skipped: result.skipped, wroteHeader: result.wroteHeader }, { added: 1, skipped: 1, wroteHeader: false });
    assert.deepEqual(sheet.rows().map((row) => row[0]), ["title", "Job 1", "Job 2"]);
});

test("numbers and yes/no stay what they are, and text never becomes a formula", async () => {
    const sheet = fakeSheets();
    await save(sheet, [{ price: 12.5, open: false, title: "=1+1" }]);
    assert.deepEqual(sheet.tab().cells[1], [12.5, false, "=1+1"]);
});

test("a long list goes in several requests, in order", async () => {
    const sheet = fakeSheets({ rows: [["title", "url"], ["Old", "https://example.com/old"]], rowCount: 2 });
    await save(sheet, Array.from({ length: 1200 }, (_, n) => item(n)));
    assert.equal(sheet.changes.length, 3);
    assert.deepEqual(sheet.rows().slice(2).map((row) => row[0]), Array.from({ length: 1200 }, (_, n) => `Job ${n}`));
});
