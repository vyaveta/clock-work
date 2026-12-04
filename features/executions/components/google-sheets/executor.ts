import Handlebars from "handlebars";
import { NonRetriableError } from "inngest";
import type { NodeExecutor } from "@/features/executions/types";
import { googleSheetsChannel } from "@/inngest/channels/google-sheets";
import { inngest } from "@/inngest/client";
import prisma from "@/lib/db";
import { getSheetsAccessToken } from "./access-token";
import { parseSpreadsheetId, runSheetsOperation, type SheetsOperation } from "./sheets-api";

Handlebars.registerHelper("json", (context: unknown) => new Handlebars.SafeString(JSON.stringify(context, null, 2)));

type GoogleSheetsData = {
    variableName?: string;
    operation?: SheetsOperation;
    spreadsheet?: string;
    sheetName?: string;
    columns?: { column: string; value: string }[];
    matchColumn?: string;
    limit?: number;
    parseValues?: boolean;
};

export const googleSheetsExecutor: NodeExecutor<GoogleSheetsData> = async ({ data, nodeId, workflowId, context, step }) => {
    const channel = googleSheetsChannel({ name: nodeId });

    try {
        const { variableName, operation, spreadsheet, sheetName } = data;
        if (!variableName || !operation || !spreadsheet || !sheetName) {
            throw new NonRetriableError("Configure the Google Sheets node and save the workflow.");
        }

        await step.realtime.publish(`status-loading-${nodeId}`, channel.status, { nodeId, status: "loading" });

        // Cell values are plain text, so HTML escaping is turned off.
        const render = (template: string) => Handlebars.compile(template, { noEscape: true })(context);
        const spreadsheetId = parseSpreadsheetId(render(spreadsheet));
        if (!spreadsheetId) throw new NonRetriableError("Enter a Google Sheets URL or spreadsheet ID.");

        const result = await step.run(`google-sheets-${nodeId}`, async () => {
            const { userId } = await prisma.workFlow.findUniqueOrThrow({ where: { id: workflowId }, select: { userId: true } });
            return runSheetsOperation({
                accessToken: await getSheetsAccessToken(userId),
                spreadsheetId,
                sheetName: render(sheetName),
                operation,
                columns: (data.columns ?? []).map(({ column, value }) => ({ column, value: render(value) })),
                matchColumn: data.matchColumn,
                limit: data.limit ?? 100,
                parseValues: data.parseValues ?? false,
            });
        });

        await step.realtime.publish(`status-success-${nodeId}`, channel.status, { nodeId, status: "success" });

        return { ...context, [variableName]: result };
    } catch (error) {
        const message = error instanceof Error ? error.message : "Google Sheets node failed";
        await inngest.realtime.publish(channel.status, { nodeId, status: "error", error: message });
        throw new NonRetriableError(message);
    }
};
