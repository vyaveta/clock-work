/** Job tracker stored in a Google Sheet. Values are always written RAW so scraped text cannot become a formula. */

export const JOB_COLUMNS = [
    "job_id", "company", "title", "location", "source", "job_url", "apply_url",
    "company_website", "hr_email", "email_type", "email_source", "status", "notes", "sent_at",
    "posted_at", "found_at",
] as const;

export type SheetTarget = { accessToken: string; spreadsheetId: string; sheetName: string };
export type SheetRow = Record<string, string> & { row_number: string };

const columnLetter = (index: number): string =>
    (index >= 26 ? columnLetter(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + (index % 26));

const client = ({ accessToken, spreadsheetId, sheetName }: SheetTarget, fetcher: typeof fetch) => {
    const sheet = `'${sheetName.replace(/'/g, "''")}'`;
    const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values`;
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

    return {
        missingTab,
        createTab: () => call(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
            requests: [{ addSheet: { properties: { title: sheetName } } }],
        }),
        writeHeader: (header: string[]) => call(`${base}:batchUpdate`, {
            valueInputOption: "RAW",
            data: [{ range: `${sheet}!A1`, values: [header] }],
        }),
        async read() {
            const values = (await call<{ values?: unknown[][] }>(`${base}/${encodeURIComponent(sheet)}`)).values ?? [];
            const header = (values[0] ?? []).map((cell) => String(cell).trim());
            const rows = values.slice(1).map((cells, index) => ({
                ...Object.fromEntries(header.map((name, column) => [name, String(cells[column] ?? "")])),
                row_number: String(index + 2),
            })) as SheetRow[];
            return { header, rows };
        },
        append: (rows: string[][]) => call(`${base}/${encodeURIComponent(sheet)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: rows }),
        updateCells: (header: string[], rowNumber: string, changes: Record<string, string>) => call(`${base}:batchUpdate`, {
            valueInputOption: "RAW",
            data: Object.entries(changes)
                .filter(([name]) => header.includes(name))
                .map(([name, value]) => ({ range: `${sheet}!${columnLetter(header.indexOf(name))}${rowNumber}`, values: [[value]] })),
        }),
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
    const header: string[] = existingHeader.length ? existingHeader : [...JOB_COLUMNS];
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
    const added = existingHeader.length ? ["posted_at", "found_at"].filter((name) => !header.includes(name)) : [];
    if (added.length) {
        header.push(...added);
        await sheet.writeHeader(header);
    }

    const values = fresh.map((job) => header.map((name) => String((job as Record<string, string | undefined>)[name] ?? "")));
    if (!existingHeader.length) values.unshift(header);
    if (values.length) await sheet.append(values);
    return { added: fresh.length, skipped: jobs.length - fresh.length };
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
