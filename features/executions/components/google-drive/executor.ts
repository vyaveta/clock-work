import Handlebars from "handlebars";
import { NonRetriableError } from "inngest";
import type { NodeExecutor } from "@/features/executions/types";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { getGoogleAccessToken } from "@/features/google/access-token";
import prisma from "@/lib/db";
import { DRIVE_SCOPE } from "../google-sheets/scope";
import { DRIVE_OPERATIONS, MAX_TEXT_CHARS, NEEDS_FILE, NEEDS_NAME, driveProblem, parseDriveId, toGoogleDriveData } from "./config";
import { runDriveOperation, type DriveRequest } from "./drive-api";

Handlebars.registerHelper("json", (context: unknown) => new Handlebars.SafeString(JSON.stringify(context, null, 2)));

const fail = (message: string) => new NonRetriableError(`Google Drive: ${message}`);

export const googleDriveExecutor: NodeExecutor = (params) =>
    withNodeStatus(params.step, params.nodeId, "The Google Drive step failed", async () => {
        const { data, nodeId, workflowId, context, step, report } = params;
        const config = toGoogleDriveData(data);
        const problem = driveProblem(config);
        if (problem) throw fail(problem.message);
        if (!config.variableName) throw fail("Name the result in the step's settings.");

        // File contents and names are plain text, so HTML escaping is turned off.
        const render = (template: string) => Handlebars.compile(template, { noEscape: true })(context);
        const idOf = (template: string, what: "file" | "folder") => {
            const value = render(template).trim();
            const id = parseDriveId(value);
            // A variable that came out empty would otherwise act on the wrong place.
            if (!id && template.trim()) {
                throw fail(value ? `"${value.slice(0, 80)}" is not a ${what} link or id.` : `The ${what} came out empty. Check the variable you used.`);
            }
            return id;
        };

        const request: DriveRequest = {
            operation: config.operation,
            name: render(config.name).trim(),
            fileId: NEEDS_FILE.includes(config.operation) ? idOf(config.driveFile, "file") : null,
            folderId: ["list", "create", "folder", "move"].includes(config.operation) ? idOf(config.driveFolder, "folder") : null,
            type: config.type,
            limit: config.limit,
            format: config.format,
            content: config.operation === "create" ? render(config.content) : "",
            shareWith: config.shareWith,
            email: render(config.email).trim(),
            role: config.role,
            notify: config.notify,
        };
        if (NEEDS_NAME.includes(config.operation) && !request.name) throw fail("The name came out empty. Check the variable you used.");
        if (config.operation === "share" && config.shareWith === "person" && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(request.email)) {
            throw fail("Enter one valid email address to share with.");
        }
        if (request.content.length > MAX_TEXT_CHARS) throw fail(`The text is longer than ${MAX_TEXT_CHARS.toLocaleString("en-US")} characters.`);

        report?.({
            input: {
                operation: DRIVE_OPERATIONS[config.operation],
                ...(request.fileId ? { file: request.fileId } : {}),
                ...(request.folderId ? { folder: request.folderId } : {}),
                ...(request.name ? { name: request.name } : {}),
                ...(config.operation === "create" ? { characters: request.content.length } : {}),
                ...(config.operation === "share" ? { sharedWith: config.shareWith === "anyone" ? "anyone with the link" : request.email, role: config.role } : {}),
            },
        });

        const result = await step.run(`google-drive-${nodeId}`, async () => {
            const { userId } = await prisma.workFlow.findUniqueOrThrow({ where: { id: workflowId }, select: { userId: true } });
            const token = await getGoogleAccessToken(userId, DRIVE_SCOPE, "Connect Google and allow Drive access in the Google Drive step.");
            return runDriveOperation(token, request);
        });
        return { ...context, [config.variableName]: result };
    });
