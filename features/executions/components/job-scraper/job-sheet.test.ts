/** Where the job tracker's rows end up in the sheet, against a stand-in for the Sheets API. No network. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeSheets, only } from "../google-sheets/fake-sheets";
import { addJobsToSheet, JOB_COLUMNS, type NewJobRow } from "./job-sheet";

const DESCRIPTION = JOB_COLUMNS.indexOf("description");
const NOTES = JOB_COLUMNS.indexOf("notes");

const job = (n: number, extra: Partial<NewJobRow> = {}): NewJobRow => ({
  job_id: `id${n}`, job_url: `https://jobs.example/${n}`, company: `Company ${n}`, title: "Developer", ...extra,
});

function tracker(start?: Parameters<typeof fakeSheets>[0]) {
  const sheet = fakeSheets(start);
  return { ...sheet, add: (jobs: NewJobRow[]) => addJobsToSheet({ accessToken: "token", spreadsheetId: "sheet-id", sheetName: "Jobs" }, jobs, sheet.fetcher) };
}

test("a tab that is not there yet is made, with the columns in row 1 and the jobs from row 2", async () => {
  const sheet = tracker(null);
  assert.deepEqual(await sheet.add([job(1), job(2)]), { added: 2, skipped: 0, described: 0 });
  assert.deepEqual(sheet.rows()[0], [...JOB_COLUMNS]);
  assert.deepEqual(sheet.rows().slice(1).map((row) => row[0]), ["id1", "id2"]);
});

test("text left far down and to the side does not decide where the jobs go", async () => {
  // Row 1 empty, and old descriptions in column Q of rows 2 to 229, as after clearing only part of a tab.
  const sheet = tracker({ rows: [[], ...Array.from({ length: 228 }, () => only(DESCRIPTION, "old text"))] });
  await sheet.add([job(1), job(2)]);
  assert.deepEqual(sheet.rows()[0], [...JOB_COLUMNS]);
  assert.deepEqual(sheet.rows().slice(1, 3).map((row) => row[0]), ["id1", "id2"]);
  // Nothing was written over: all of it moved down below the new jobs.
  assert.equal(sheet.rows().length, 231);
  assert.ok(sheet.rows().slice(3).every((row) => row[0] === "" && row[DESCRIPTION] === "old text"));
});

test("the next run finds the columns, skips what it saved, and adds below the last job", async () => {
  const sheet = tracker();
  await sheet.add([job(1), job(2)]);
  assert.deepEqual(await sheet.add([job(1), job(2), job(3)]), { added: 1, skipped: 2, described: 0 });
  assert.deepEqual(sheet.rows().map((row) => row[0]), ["job_id", "id1", "id2", "id3"]);
});

test("a note below the jobs is not a job: new jobs go above it", async () => {
  const sheet = tracker({ rows: [[...JOB_COLUMNS], ["id1", "Company 1", "Developer"], [], [], only(NOTES, "call on Monday")] });
  await sheet.add([job(2)]);
  assert.deepEqual(sheet.rows().map((row) => row[0] || row[NOTES] || ""), ["job_id", "id1", "id2", "", "", "call on Monday"]);
});

test("rows and columns are added to a tab that is too small", async () => {
  const empty = tracker({ rowCount: 1, columnCount: 5 });
  await empty.add([job(1), job(2), job(3)]);
  assert.deepEqual(empty.rows().map((row) => row[0]), ["job_id", "id1", "id2", "id3"]);
  assert.equal(empty.tab().columnCount, JOB_COLUMNS.length);

  // The last job is on the tab's last row, so there is no row to insert above.
  const full = tracker({ rows: [[...JOB_COLUMNS], ["id1", "Company 1", "Developer"]], rowCount: 2 });
  await full.add([job(2)]);
  assert.deepEqual(full.rows().map((row) => row[0]), ["job_id", "id1", "id2"]);
});

test("an older tracker gets the columns it is missing after its own, and its descriptions filled in", async () => {
  const older = JOB_COLUMNS.slice(0, 14);
  const sheet = tracker({ rows: [[...older], ["id1", "Company 1", "Developer"]], columnCount: 14 });
  assert.deepEqual(await sheet.add([job(1, { description: "One" }), job(2, { description: "Two" })]), { added: 1, skipped: 1, described: 1 });
  assert.deepEqual(sheet.rows()[0], [...older, "posted_at", "found_at", "description"]);
  assert.deepEqual(sheet.rows().slice(1).map((row) => [row[0], row[DESCRIPTION]]), [["id1", "One"], ["id2", "Two"]]);
});

test("scraped text that looks like a formula is stored as text", async () => {
  const sheet = tracker();
  await sheet.add([job(1, { company: '=HYPERLINK("https://bad.example")' })]);
  assert.equal(sheet.rows()[1][1], '=HYPERLINK("https://bad.example")');
});

test("a run with nothing new changes nothing", async () => {
  const sheet = tracker({ rows: [[...JOB_COLUMNS], ["id1", "Company 1", "Developer"]] });
  assert.deepEqual(await sheet.add([job(1)]), { added: 0, skipped: 1, described: 0 });
  assert.deepEqual(sheet.changes, []);
});
