/** Where the Google Sheets step adds rows, against a stand-in for the Sheets API. No network. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeSheets, only } from "./fake-sheets";
import { runSheetsOperation, type SheetsRequest } from "./sheets-api";

const names = ["name", "email"];

function step(sheet: ReturnType<typeof fakeSheets>, name: string, extra: Partial<SheetsRequest> = {}) {
    return runSheetsOperation({
        accessToken: "token",
        spreadsheetId: "sheet-id",
        sheetName: "Jobs",
        operation: "append",
        columns: [{ column: "name", value: name }, { column: "email", value: `${name}@example.com` }],
        limit: 100,
        parseValues: false,
        ...extra,
    }, sheet.fetcher);
}

test("a row goes right below the table, from column A, whatever is left elsewhere in the tab", async () => {
    // Text left in unnamed column Q far down, as after clearing only part of a tab.
    const sheet = fakeSheets({ rows: [names, ["Asha", "asha@example.com"], [], ...Array.from({ length: 200 }, () => only(16, "old text"))] });
    assert.deepEqual(await step(sheet, "Ravi"), { updated: false, appended: true, updatedRange: "'Jobs'!A3:B3" });
    assert.deepEqual(sheet.rows()[2], ["Ravi", "Ravi@example.com"]);
    assert.equal(sheet.rows().filter((row) => row[16] === "old text").length, 200);
});

test("with only the names in the tab, the first row goes to row 2", async () => {
    const sheet = fakeSheets({ rows: [names, ...Array.from({ length: 228 }, () => only(16, "old text"))] });
    await step(sheet, "Ravi");
    assert.deepEqual(sheet.rows()[1], ["Ravi", "Ravi@example.com"]);
});

test("two rows added at once are both kept, also at the end of the tab", async () => {
    const sheet = fakeSheets({ rows: [names, ["Asha", "asha@example.com"]], rowCount: 2 });
    await Promise.all([step(sheet, "Ravi"), step(sheet, "Mina")]);
    assert.deepEqual(sheet.rows().map((row) => row[0]).sort(), ["Asha", "Mina", "Ravi", "name"]);
});

test("add or update changes the matching row, or adds one below the table", async () => {
    const sheet = fakeSheets({ rows: [names, ["Asha", "old@example.com"], [], only(16, "old text")] });
    const upsert = { operation: "append_or_update" as const, matchColumn: "name" };
    assert.equal((await step(sheet, "Asha", upsert)).updated, true);
    assert.equal((await step(sheet, "Ravi", upsert)).appended, true);
    assert.deepEqual(sheet.rows().slice(1, 3), [["Asha", "Asha@example.com"], ["Ravi", "Ravi@example.com"]]);
});

test("with typed values on, append is pointed at the table's last row", async () => {
    // A blank row inside the data, and leftovers far down: the new row still goes under the last row.
    const sheet = fakeSheets({ rows: [names, ["Asha", "a@example.com"], [], ["Sam", "s@example.com"], [], [], only(16, "old text")] });
    await step(sheet, "Ravi", { parseValues: true });
    assert.deepEqual(sheet.rows()[4], ["Ravi", "Ravi@example.com"]);
});

test("with typed values on, rows that start further right do not shift the columns", async () => {
    const sheet = fakeSheets({ rows: [names, ["Asha", "a@example.com"], [], ["", "no-name@example.com"]] });
    await step(sheet, "Ravi", { parseValues: true });
    // Under the block of the names instead, with each value in its own column.
    assert.deepEqual(sheet.rows()[2], ["Ravi", "Ravi@example.com"]);
});
