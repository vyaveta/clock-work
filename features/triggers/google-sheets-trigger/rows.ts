/** Pure rules for which sheet rows should start a workflow. */
export type SheetTriggerConfig = {
    spreadsheet: string;
    sheetName: string;
    /** new_row: any added row. column_value: a column is filled in or changes. */
    event: "new_row" | "column_value";
    watchColumn: string;
    /** column_value only. value: once per distinct value. row: once per row and value. */
    runOnce: "value" | "row";
    /** Optional column that identifies a row, so editing or sorting does not look like a new row. */
    idColumn: string;
    filterColumn: string;
    filterMode: "only" | "skip";
    /** Comma separated. */
    filterValues: string;
    includeExisting: boolean;
    variableName: string;
    /** Header names last loaded from the sheet, used for variable hints. */
    columns: string[];
};

export const toSheetTriggerConfig = (data?: Record<string, unknown>): SheetTriggerConfig => ({
    spreadsheet: String(data?.spreadsheet ?? ""),
    sheetName: String(data?.sheetName ?? "Sheet1"),
    event: data?.event === "column_value" || (!data?.event && data?.watchColumn) ? "column_value" : "new_row",
    watchColumn: String(data?.watchColumn ?? ""),
    runOnce: data?.runOnce === "value" ? "value" : "row",
    idColumn: String(data?.idColumn ?? ""),
    filterColumn: String(data?.filterColumn ?? ""),
    filterMode: data?.filterMode === "skip" ? "skip" : "only",
    filterValues: String(data?.filterValues ?? ""),
    includeExisting: data?.includeExisting === true,
    variableName: String(data?.variableName ?? "googleSheet"),
    columns: Array.isArray(data?.columns) ? data.columns.map(String) : [],
});

export type TriggerRow = { key: string; rowNumber: number; row: Record<string, string> };

const normalize = (value: string | undefined) => value?.trim().toLowerCase() ?? "";

/** Each result has a key; a workflow runs once per key. */
export function findTriggerRows(rows: Record<string, unknown>[], config: SheetTriggerConfig): TriggerRow[] {
    const listed = new Set(config.filterValues.split(",").map(normalize).filter(Boolean));
    const found = new Map<string, TriggerRow>();
    for (const raw of rows) {
        const { row_number, ...cells } = raw;
        const row = Object.fromEntries(Object.entries(cells).map(([name, value]) => [name, String(value ?? "")]));
        if (config.filterColumn && listed.size) {
            const matches = listed.has(normalize(row[config.filterColumn]));
            if (config.filterMode === "only" ? !matches : matches) continue;
        }
        const id = config.idColumn ? normalize(row[config.idColumn]) : "";
        // A row still waiting for its ID is picked up once it has one.
        if (config.idColumn && !id) continue;

        let key: string;
        if (config.event === "column_value") {
            const value = normalize(row[config.watchColumn]);
            if (!value) continue;
            key = config.runOnce === "value" ? value : JSON.stringify([id || String(row_number), value]);
        } else {
            // Without an ID column the whole content is the identity, which survives sorting.
            key = id || JSON.stringify(Object.entries(row).sort(([a], [b]) => a.localeCompare(b)));
        }
        if (!found.has(key)) found.set(key, { key, rowNumber: Number(row_number), row });
    }
    return [...found.values()];
}
