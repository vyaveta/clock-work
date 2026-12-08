import { createHash } from "node:crypto";
import { inngest } from "@/inngest/client";
import prisma from "@/lib/db";
import { NodeType } from "@/lib/generated/prisma/enums";
import { getSheetsAccessToken } from "@/features/executions/components/google-sheets/access-token";
import { parseSpreadsheetId, runSheetsOperation } from "@/features/executions/components/google-sheets/sheets-api";
import { findTriggerRows, toSheetTriggerConfig } from "./rows";

/** Upper bound per check, so a large paste cannot send hundreds of emails at once. */
const MAX_RUNS_PER_CHECK = 10;
const BASELINE = "__baseline__";
const hash = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 32);

export const pollGoogleSheetTriggers = inngest.createFunction(
    { id: "poll-google-sheet-triggers", name: "Google Sheets trigger: check for new rows", concurrency: 1, retries: 0, triggers: [
        { event: "sheets/changed" },
        // Backup timer, off while testing the webhook alone. Uncomment to check every 5 minutes.
        // { cron: "*/5 * * * *" },
    ] },
    async ({ event, step }) => {
        // A webhook call checks one workflow; a timer run (if enabled) checks all of them.
        const workflowId = event.name === "sheets/changed" ? String(event.data.workflowId) : undefined;
        const nodes = await step.run("load-sheet-triggers", () => prisma.node.findMany({
            // A banned owner's sheets are not read: their runs would be refused anyway.
            where: { type: NodeType.GOOGLE_SHEETS_TRIGGER, workflowId, workflow: { user: { banned: false } } },
            select: { id: true, workflowId: true, data: true, workflow: { select: { userId: true, name: true } } },
        }));

        let started = 0;
        for (const node of nodes) {
            const config = toSheetTriggerConfig(node.data as Record<string, unknown>);
            const spreadsheetId = parseSpreadsheetId(config.spreadsheet);
            if (!spreadsheetId || !config.sheetName || (config.event === "column_value" && !config.watchColumn)) continue;
            // Changing what is watched starts a fresh history.
            const scope = `${node.id}:${hash(JSON.stringify([spreadsheetId, config.sheetName, config.event, config.watchColumn, config.runOnce, config.idColumn]))}`;

            try {
                const pending = await step.run(`check-${node.id}`, async () => {
                    const result = await runSheetsOperation({
                        accessToken: await getSheetsAccessToken(node.workflow.userId),
                        spreadsheetId,
                        sheetName: config.sheetName,
                        operation: "read",
                        columns: [],
                        limit: 10_000,
                        parseValues: false,
                    });
                    const rows = findTriggerRows((result as { rows: Record<string, unknown>[] }).rows, config)
                        .map((row) => ({ ...row, key: hash(row.key) }));
                    const seen = new Set((await prisma.sheetTriggerRow.findMany({ where: { scope }, select: { key: true } })).map((entry) => entry.key));

                    if (!seen.has(BASELINE)) {
                        // First check: remember what is already there unless the user asked to process it.
                        const remember = config.includeExisting ? [] : rows.map((row) => row.key);
                        await prisma.sheetTriggerRow.createMany({
                            data: [BASELINE, ...remember].map((key) => ({ scope, key })),
                            skipDuplicates: true,
                        });
                        return config.includeExisting ? rows.slice(0, MAX_RUNS_PER_CHECK) : [];
                    }
                    return rows.filter((row) => !seen.has(row.key)).slice(0, MAX_RUNS_PER_CHECK);
                });
                if (!pending.length) continue;

                await step.sendEvent(`start-${node.id}`, pending.map((row) => ({
                    // The id stops a duplicate run if recording the row below fails.
                    id: `sheet-${scope}-${row.key}`,
                    name: "workflow/execute",
                    data: {
                        workflowId: node.workflowId,
                        triggerNodeId: node.id,
                        // Visible in the Inngest run input, to tell where a run came from.
                        source: { trigger: "Google Sheets", workflow: node.workflow.name, sheet: config.sheetName, rowNumber: row.rowNumber },
                        initialData: { [config.variableName]: { rowNumber: row.rowNumber, row: row.row } },
                    },
                })));
                await step.run(`record-${node.id}`, () => prisma.sheetTriggerRow.createMany({
                    data: pending.map((row) => ({ scope, key: row.key })),
                    skipDuplicates: true,
                }));
                started += pending.length;
            } catch (error) {
                // One broken sheet must not stop the other users' triggers.
                console.error("Google Sheets trigger check failed", { nodeId: node.id, error: error instanceof Error ? error.message : error });
            }
        }
        return { checked: nodes.length, started };
    },
);
