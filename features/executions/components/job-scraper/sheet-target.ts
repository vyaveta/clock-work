import "server-only";
import { NonRetriableError } from "inngest";
import prisma from "@/lib/db";
import { getSheetsAccessToken } from "../google-sheets/access-token";
import { parseSpreadsheetId } from "../google-sheets/sheets-api";
import type { SheetTarget } from "./job-sheet";

/** Resolve inside the step that uses it, so the access token is never stored in Inngest state. */
export async function getJobSheetTarget(workflowId: string, spreadsheet?: string, sheetName?: string): Promise<SheetTarget> {
  const spreadsheetId = parseSpreadsheetId(spreadsheet ?? "");
  if (!spreadsheetId || !sheetName) throw new NonRetriableError("Enter the spreadsheet URL and tab name in the node settings.");
  const { userId } = await prisma.workFlow.findUniqueOrThrow({ where: { id: workflowId }, select: { userId: true } });
  return { accessToken: await getSheetsAccessToken(userId), spreadsheetId, sheetName };
}
