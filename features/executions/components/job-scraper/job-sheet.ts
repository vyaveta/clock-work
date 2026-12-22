/** Job tracker stored in a Google Sheet. Values are always written RAW so scraped text cannot become a formula. */

import { insertRows } from "../google-sheets/insert-rows";

export const JOB_COLUMNS = [
    "job_id", "company", "title", "location", "source", "job_url", "apply_url",
    "company_website", "hr_email", "email_type", "email_source", "status", "notes", "sent_at",
    // Last, so its long text can spill into the empty cells to its right.
    "posted_at", "found_at", "description",
] as const;

export type SheetTarget = { accessToken: string; spreadsheetId: string; sheetName: string };
export type SheetRow = Record<string, string> & { row_number: string };

const columnLetter = (index: number): string =>
    (index >= 26 ? columnLetter(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + (index % 26));

const client = ({ accessToken, spreadsheetId, sheetName }: SheetTarget, fetcher: typeof fetch) => {
    const sheet = `'${sheetName.replace(/'/g, "''")}'`;
    const book = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`;
    const base = `${book}/values`;
    const call = async <T>(url: string, body?: unknown): Promise<T> => {
        const response = await fetcher(url, {
            method: body ? "POST" : "GET",
            headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
            body: body ? JSON.stringify(body) : undefined,
        });
        const result = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
        if (!response.ok) throw new Error(result.error?.message || `Google Sheets request failed (${response.status}).`);
        return result as T;
    };

    const missingTab = (error: unknown) => error instanceof Error && error.message.startsWith("Unable to parse range");

    /** Writes cells in several rows with one request. Columns missing from the header are skipped. */
    const updateRows = (header: string[], updates: Array<{ rowNumber: string; changes: Record<string, string> }>) => call(`${base}:batchUpdate`, {
        valueInputOption: "RAW",
        data: updates.flatMap(({ rowNumber, changes }) => Object.entries(changes)
            .filter(([name]) => header.includes(name))
            .map(([name, value]) => ({ range: `${sheet}!${columnLetter(header.indexOf(name))}${rowNumber}`, values: [[value]] }))),
    });

    return {
        missingTab,
        createTab: () => call(`${book}:batchUpdate`, {
            requests: [{ addSheet: { properties: { title: sheetName } } }],
        }),
        insertRows: (options: Parameters<typeof insertRows>[1]) => insertRows({ call, spreadsheetId, sheetName }, options),
        async read() {
            const values = (await call<{ values?: unknown[][] }>(`${base}/${encodeURIComponent(sheet)}`)).values ?? [];
            const header = (values[0] ?? []).map((cell) => String(cell).trim());
            const rows = values.slice(1).map((cells, index) => ({
                ...Object.fromEntries(header.map((name, column) => [name, String(cells[column] ?? "")])),
                row_number: String(index + 2),
            })) as SheetRow[];
            return { header, rows };
        },
        updateRows,
        updateCells: (header: string[], rowNumber: string, changes: Record<string, string>) => updateRows(header, [{ rowNumber, changes }]),
    };
};

export type NewJobRow = Partial<Record<(typeof JOB_COLUMNS)[number], string>> & { job_id: string; job_url: string };

/** Adds jobs that are not in the sheet yet. An empty sheet gets the tracker header first. */
export async function addJobsToSheet(target: SheetTarget, jobs: NewJobRow[], fetcher: typeof fetch = fetch) {
    const sheet = client(target, fetcher);
    const { header: existingHeader, rows } = await sheet.read().catch(async (error) => {
        if (!sheet.missingTab(error)) throw error;
        await sheet.createTab();
        return { header: [] as string[], rows: [] as SheetRow[] };
    });
    // Row 1 with nothing in it means the columns are not there yet, whatever may be further down.
    const hasHeader = existingHeader.some(Boolean);
    const header: string[] = hasHeader ? existingHeader : [...JOB_COLUMNS];
    // Names already in row 1 are left alone: only what comes after them is written.
    const namedColumns = hasHeader ? existingHeader.length : 0;
    const missing = ["job_id", "company", "title"].filter((name) => !header.includes(name));
    if (missing.length) throw new Error(`Row 1 of the sheet is missing: ${missing.join(", ")}. Use an empty tab to have the columns created.`);

    const knownIds = new Set(rows.map((row) => row.job_id).filter(Boolean));
    const knownUrls = new Set(rows.map((row) => row.job_url).filter(Boolean));
    const fresh = jobs.filter((job) => {
        if (knownIds.has(job.job_id) || knownUrls.has(job.job_url)) return false;
        knownIds.add(job.job_id);
        knownUrls.add(job.job_url);
        return true;
    });

    // Trackers made before a column existed get it added at the end.
    if (hasHeader) header.push(...["posted_at", "found_at", "description"].filter((name) => !header.includes(name)));

    const values = fresh.map((job) => header.map((name) => String((job as Record<string, string | undefined>)[name] ?? "")));
    // New jobs go right below the last job. Notes or leftovers further down are not jobs, and move down.
    const lastJob = [...rows].reverse().find((row) => [row.job_id, row.job_url, row.company, row.title].some((cell) => cell?.trim()));
    await sheet.insertRows({ after: lastJob ? Number(lastJob.row_number) : 1, rows: values, names: header.slice(namedColumns), namesFrom: namedColumns });

    // Rows saved before their description could be read get it now. Descriptions already there are left alone.
    const byKey = new Map<string, SheetRow>();
    for (const row of rows) {
        if (row.job_url) byKey.set(`url:${row.job_url}`, row);
        if (row.job_id) byKey.set(`id:${row.job_id}`, row);
    }
    const fills = new Map<string, string>();
    for (const job of jobs) {
        const row = byKey.get(`id:${job.job_id}`) ?? byKey.get(`url:${job.job_url}`);
        if (row && job.description && !row.description?.trim()) fills.set(row.row_number, job.description);
    }
    if (fills.size) await sheet.updateRows(header, [...fills].map(([rowNumber, description]) => ({ rowNumber, changes: { description } })));
    return { added: fresh.length, skipped: jobs.length - fresh.length, described: fills.size };
}

/** The job links among `urls` whose rows already have a description. */
export async function describedSheetUrls(target: SheetTarget, urls: string[], fetcher: typeof fetch = fetch) {
    if (!urls.length) return [];
    const sheet = client(target, fetcher);
    const { rows } = await sheet.read().catch((error) => {
        if (!sheet.missingTab(error)) throw error;
        return { header: [] as string[], rows: [] as SheetRow[] };
    });
    const wanted = new Set(urls);
    return rows.filter((row) => wanted.has(row.job_url) && row.description?.trim()).map((row) => row.job_url);
}

/** Rows that name a company, have no email yet and are not finished. Never-checked rows come first. */
export async function getRowsNeedingEmail(target: SheetTarget, limit: number, fetcher: typeof fetch = fetch) {
    const sheet = client(target, fetcher);
    const { header, rows } = await sheet.read().catch((error) => {
        if (!sheet.missingTab(error)) throw error;
        throw new Error(`The spreadsheet has no tab named "${target.sheetName}". Run Job Search first or fix the tab name.`);
    });
    const missing = ["company", "hr_email"].filter((name) => !header.includes(name));
    if (missing.length) throw new Error(`Row 1 of the sheet is missing: ${missing.join(", ")}.`);
    return rows
        .filter((row) => row.company?.trim() && !row.hr_email?.trim() && !/^(skip|sent|drafted|same_contact)$/i.test(row.status?.trim() ?? ""))
        .sort((a, b) => Number(a.status === "needs_email") - Number(b.status === "needs_email"))
        .slice(0, limit);
}

/**
 * Re-reads the sheet first so sorting or inserting rows mid-run cannot misdirect a write.
 * Returns "saved", "skipped" (row moved or already has an email) or "same_contact".
 */
export async function updateJobRow(target: SheetTarget, original: SheetRow, changes: Record<string, string>, fetcher: typeof fetch = fetch) {
    const sheet = client(target, fetcher);
    const { header, rows } = await sheet.read();
    const current = rows.find((row) => original.job_id
        ? row.job_id === original.job_id
        : row.row_number === original.row_number && row.company === original.company && row.title === original.title);
    // Leave the row alone if it moved or the user filled in an email meanwhile.
    if (!current || current.hr_email?.trim()) return "skipped" as const;

    // An address already on another row is not written again: a sheet trigger on
    // hr_email would otherwise email the same person once per row.
    const email = changes.hr_email?.trim().toLowerCase();
    const other = email && rows.find((row) => row !== current && row.hr_email?.trim().toLowerCase() === email);
    if (other) {
        const { hr_email: _email, email_type: _type, email_source: _source, ...rest } = changes;
        await sheet.updateCells(header, current.row_number, {
            ...rest,
            status: "same_contact",
            ...(current.notes?.trim() ? {} : { notes: `Same HR email as row ${other.row_number}: ${changes.hr_email}` }),
        });
        return "same_contact" as const;
    }
    await sheet.updateCells(header, current.row_number, changes);
    return "saved" as const;
}
