import { NonRetriableError } from "inngest";
import prisma from "@/lib/db";
import { getCredentialValue } from "@/features/credentials/server/get-credential-value";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import type { NodeExecutor, NodeExecutorParams } from "@/features/executions/types";
import { fill } from "@/features/meta/server/template";
import { getSheetsAccessToken } from "../google-sheets/access-token";
import { parseSpreadsheetId } from "../google-sheets/sheets-api";
import { ApifyError, FINISHED, abortRun, fitItems, getItems, getRun, renderInput, startRun } from "./api";
import { apifyProblem, parseActor, splitNames, toApifyData, type ApifyData } from "./config";
import { maskedInput } from "./mask";
import { checkSheet, saveItemsToSheet } from "./sheet-save";

type Params = NodeExecutorParams<Partial<ApifyData>>;

/** How long one check on the run waits for it to finish. Apify answers sooner if the run ends sooner. */
const POLL_SECONDS = 25;
/** Apify stops a run at its own timeout; this is how long past it a run may go on before the step stops it too. */
const GRACE_MS = 90_000;
/** Checks that failed one after another, before the step gives up. */
const MOST_FAILED_CHECKS = 6;

/**
 * Apify: runs an Actor (a ready-made scraper) with the given input, waits for it to finish, and gives later steps its
 * items as a list. Each stage is its own step of the run, so a replay never starts a second Actor, and the token is read
 * inside the stage that needs it and never returned from a step: what a step returns is kept by Inngest.
 * See documentation/ASSETS_AND_APIFY_NODES.md.
 */
export const apifyExecutor: NodeExecutor<Partial<ApifyData>> = (params) =>
    withNodeStatus(params.step, params.nodeId, "Could not run the Actor", () => scrape(params));

/** What the step tells the person when Apify failed: clear words, and no second try for what would not change. */
const toStepError = (error: unknown) =>
    error instanceof NonRetriableError ? error
        : error instanceof ApifyError ? new NonRetriableError(`Apify: ${error.message}`, { cause: error })
            : error;

async function scrape({ data, nodeId, workflowId, context, step, report }: Params) {
    const config = toApifyData(data);
    // Bad settings won't get better on a retry.
    const problem = apifyProblem(config);
    if (problem) throw new NonRetriableError(`Apify: ${problem.message}`);
    const actor = parseActor(config.actor);
    if (!actor.ok) throw new NonRetriableError(`Apify: ${actor.message}`);

    const input = renderInput(config.input, context);
    if (!input.ok) throw new NonRetriableError(`Apify: ${input.message}`);

    // Checked before the Actor starts, so a typo in the sheet's address does not cost a run.
    let sheet: { spreadsheetId: string; sheetName: string } | null = null;
    if (config.saveToSheet) {
        const spreadsheetId = parseSpreadsheetId(fill(config.spreadsheet, context));
        const sheetName = fill(config.sheetName, context);
        if (!spreadsheetId) throw new NonRetriableError("Apify: Enter a Google Sheets link or a spreadsheet ID.");
        if (!sheetName) throw new NonRetriableError("Apify: Enter the name of the tab to save to.");
        sheet = { spreadsheetId, sheetName };
    }

    const maxCostUsd = config.maxCostUsd.trim() ? Number(config.maxCostUsd) : undefined;
    const fields = splitNames(config.fields);
    const waitMs = config.waitMinutes * 60_000;
    const planned = {
        actor: actor.label,
        input: maskedInput(input.value),
        maxItems: config.maxItems,
        maxCostUsd: maxCostUsd ?? "no limit",
        waitMinutes: config.waitMinutes,
        saveToSheet: sheet ? `${sheet.sheetName}` : undefined,
    };
    // Recorded before anything runs, so a failed run still shows what was asked of Apify.
    report?.({ input: planned });

    /** The owner and the Apify token. Called inside the step that uses them. */
    const load = async () => {
        const owner = await prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true } });
        if (!owner) throw new NonRetriableError("Workflow was not found.");
        let token: string | null;
        try {
            token = await getCredentialValue(config.credentialId, owner.userId, "APIFY");
        } catch (error) {
            throw new NonRetriableError("The saved Apify token could not be read. Save it again under Credentials.", { cause: error });
        }
        if (!token) throw new NonRetriableError("The Apify token chosen in this step was deleted. Choose another in the step's settings and save the workflow.");
        return { userId: owner.userId, token };
    };

    // 1. Start the Actor. Starting it again would run (and bill) it twice, so only "slow down" is tried again.
    const started = await step.run(`apify-start-${nodeId}`, async () => {
        const { userId, token } = await load();
        // The Google Sheet is looked at first, so a wrong link or an account that is not connected does not cost a run.
        if (sheet) {
            try {
                await checkSheet({ accessToken: await getSheetsAccessToken(userId), spreadsheetId: sheet.spreadsheetId, sheetName: sheet.sheetName });
            } catch (error) {
                if (error instanceof NonRetriableError) throw error;
                // Google could not be reached at all: nothing has run yet, so the step can safely try again.
                if (error instanceof TypeError || (error instanceof Error && error.name === "TimeoutError")) throw error;
                throw new NonRetriableError(`Apify: ${error instanceof Error ? error.message : "The Google Sheet could not be opened."} Nothing was run.`, { cause: error });
            }
        }
        try {
            const run = await startRun(token, actor, input.value, { timeoutSeconds: config.waitMinutes * 60, maxItems: config.maxItems, maxCostUsd });
            return { runId: run.id, datasetId: run.datasetId, at: Date.now() };
        } catch (error) {
            if (error instanceof ApifyError && error.kind === "busy") throw error;
            if (error instanceof ApifyError && error.kind === "unreachable") {
                throw new NonRetriableError(`Apify: ${error.message} The run may have started: look under Runs in the Apify Console before running this workflow again.`, { cause: error });
            }
            throw toStepError(error);
        }
    });

    // 2. Wait for it to finish, a short while at a time.
    const mostChecks = Math.ceil((waitMs + GRACE_MS) / (POLL_SECONDS * 1000)) + 10;
    let finished: Extract<Awaited<ReturnType<typeof check>>, { ok: true }> | null = null;
    async function check(number: number) {
        return step.run(`apify-wait-${nodeId}-${number}`, async () => {
            const { token } = await load();
            try {
                return { ok: true as const, at: Date.now(), ...(await getRun(token, started.runId, POLL_SECONDS)) };
            } catch (error) {
                // Trouble on Apify's side, or a request limit: the run itself is not affected. Try again soon.
                if (error instanceof ApifyError && (error.kind === "busy" || error.kind === "unreachable")) return { ok: false as const, at: Date.now(), message: error.message };
                throw toStepError(error);
            }
        });
    }
    const stopRun = (number: number) => step.run(`apify-stop-${nodeId}-${number}`, async () => {
        const { token } = await load();
        // Best effort: the run's own timeout stops it anyway.
        await abortRun(token, started.runId).catch(() => undefined);
        return true;
    });

    let failed = 0;
    for (let number = 0; ; number++) {
        const latest = await check(number);
        if (latest.ok) {
            failed = 0;
            if (FINISHED.has(latest.status)) {
                finished = latest;
                break;
            }
            if (latest.at - started.at > waitMs + GRACE_MS || number >= mostChecks) {
                await stopRun(number);
                throw new NonRetriableError(`Apify: The Actor was still running after ${config.waitMinutes} minutes, so it was stopped. Allow more time, or have it do less (fewer pages or results).${latest.consoleUrl ? ` Open the run: ${latest.consoleUrl}` : ""}`);
            }
        } else {
            failed++;
            if (failed >= MOST_FAILED_CHECKS) {
                throw new NonRetriableError(`Apify: ${latest.message} It was tried ${failed} times while waiting. The run may still be going: look under Runs in the Apify Console.`);
            }
            await step.sleep(`apify-pause-${nodeId}-${number}`, "10s");
        }
    }

    const consoleLink = finished.consoleUrl ? ` Open the run: ${finished.consoleUrl}` : "";
    if (finished.status === "FAILED") {
        throw new NonRetriableError(`Apify: The Actor run failed${finished.statusMessage ? `: ${finished.statusMessage}` : "."}${consoleLink}`);
    }
    if (finished.status === "TIMED-OUT") {
        throw new NonRetriableError(`Apify: The Actor ran out of time after ${config.waitMinutes} minutes and was stopped. Allow more time, or have it do less (fewer pages or results).${consoleLink}`);
    }
    if (finished.status === "ABORTED") {
        throw new NonRetriableError(`Apify: The Actor run was stopped before it finished (aborted on Apify).${consoleLink}`);
    }

    // 3. Read the items. Reading is safe to repeat, so a hiccup is simply tried again.
    const read = await step.run(`apify-items-${nodeId}`, async () => {
        const { token } = await load();
        try {
            const { items, total } = await getItems(token, started.datasetId, { limit: config.maxItems, fields });
            return fitItems(items, total);
        } catch (error) {
            if (error instanceof ApifyError && (error.kind === "busy" || error.kind === "unreachable")) throw error;
            throw toStepError(error);
        }
    });

    // 4. Add them to the Google Sheet. All the items read, not only the ones that fit in the list below.
    let savedToSheet: number | null = null;
    let sheetNote: { skipped: number; leftOut: string[] } | null = null;
    if (sheet && read.count > 0) {
        const target = sheet;
        const saved = await step.run(`apify-sheet-${nodeId}`, async () => {
            const { userId, token } = await load();
            try {
                const { items } = await getItems(token, started.datasetId, { limit: config.maxItems, fields });
                return await saveItemsToSheet({
                    accessToken: await getSheetsAccessToken(userId),
                    spreadsheetId: target.spreadsheetId,
                    sheetName: target.sheetName,
                    items,
                    columns: splitNames(config.sheetColumns),
                    uniqueBy: config.uniqueBy,
                });
            } catch (error) {
                if (error instanceof NonRetriableError) throw error;
                // Not tried again: if the rows went in before the failure, a second try would add them twice.
                throw new NonRetriableError(`Apify: ${error instanceof Error ? error.message : "The items could not be saved to Google Sheets."}`, { cause: error });
            }
        });
        savedToSheet = saved.added;
        sheetNote = { skipped: saved.skipped, leftOut: saved.leftOut };
    } else if (sheet) {
        savedToSheet = 0;
    }

    report?.({
        input: {
            ...planned,
            run: started.runId,
            status: finished.status,
            items: read.count,
            total: read.total,
            usageUsd: finished.usageUsd,
            ...(savedToSheet !== null ? { savedToSheet, alreadyInSheet: sheetNote?.skipped || undefined, notSaved: sheetNote?.leftOut.length ? sheetNote.leftOut : undefined } : {}),
        },
    });

    return {
        ...context,
        [config.variableName]: {
            items: read.items,
            count: read.count,
            total: read.total,
            truncated: read.truncated,
            status: finished.status,
            runId: started.runId,
            datasetId: started.datasetId,
            consoleUrl: finished.consoleUrl,
            usageUsd: finished.usageUsd,
            savedToSheet,
        },
    };
}
