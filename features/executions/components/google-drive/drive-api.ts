import "server-only";
import { randomUUID } from "node:crypto";
import { NonRetriableError } from "inngest";
import { extractResumeText } from "@/features/campaigns/server/resume-text";
import { DRIVE_FORMATS, DRIVE_TYPES, MAX_TEXT_CHARS, type DriveFormat, type DriveOperation, type DriveRole, type DriveType } from "./config";

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
/** Largest file "Read a file" downloads. */
const MAX_DOWNLOAD_BYTES = 10 * 1024 * 1024;
const FOLDER = "application/vnd.google-apps.folder";

type DriveFile = {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
    modifiedTime?: string;
    webViewLink?: string;
    parents?: string[];
};

type GoogleError = { error?: { message?: string; errors?: { reason?: string }[] } };

/** A message a user can act on, from Google's error. */
export function driveErrorMessage(status: number, body: GoogleError) {
    const message = body.error?.message ?? "";
    const reason = body.error?.errors?.[0]?.reason ?? "";
    if (status === 401) return "Google access expired. Open the step and connect Google again.";
    if (reason === "accessNotConfigured" || /has not been used in project|is disabled/i.test(message)) {
        return "The Google Drive API is turned off for this app. Turn it on in Google Cloud Console, under APIs & Services.";
    }
    if (reason === "insufficientPermissions" || /insufficient (authentication scopes|permission)/i.test(message)) {
        return "Google was not allowed to use your Drive. Open the step, connect Google again and tick the Drive box.";
    }
    if (reason === "exportSizeLimitExceeded") return "This document is too large for Google to turn into text.";
    if (status === 404) return "Drive could not find that file or folder. Check the link, and that this Google account can open it.";
    return message ? `Google Drive: ${message}` : `Google Drive answered with error ${status}.`;
}

/**
 * Calls Drive. `retry` is only set for reading: a busy or unreachable Drive is then tried again.
 * Changes are never repeated, since a lost answer could mean a second copy of a file.
 */
async function call(token: string, url: string, init: RequestInit = {}, retry = false) {
    const response = await fetch(url, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, ...init.headers },
        signal: AbortSignal.timeout(60_000),
    }).catch((error: unknown) => {
        const message = error instanceof Error && error.name === "TimeoutError" ? "Google Drive took too long to answer." : "Could not reach Google Drive.";
        throw retry ? new Error(message) : new NonRetriableError(message);
    });
    if (response.ok) return response;
    const body = await response.json().catch(() => ({})) as GoogleError;
    const message = driveErrorMessage(response.status, body);
    const busy = response.status === 429 || response.status >= 500 || /rateLimitExceeded/i.test(body.error?.errors?.[0]?.reason ?? "");
    if (busy && retry) throw new Error(message);
    throw new NonRetriableError(message);
}

const json = <T>(response: Response) => response.json() as Promise<T>;
const quote = (value: string) => `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

const typeName = (mimeType: string) =>
    Object.values(DRIVE_TYPES).find((type) => type.query === `mimeType = '${mimeType}'`)?.label
    ?? (mimeType.startsWith("image/") ? "Image" : mimeType);

const describeFile = (file: DriveFile) => ({
    id: file.id,
    name: file.name,
    type: typeName(file.mimeType),
    mimeType: file.mimeType,
    size: file.size ? Number(file.size) : null,
    modified: file.modifiedTime ?? null,
    link: file.webViewLink ?? `https://drive.google.com/open?id=${file.id}`,
});

const FIELDS = "id,name,mimeType,size,modifiedTime,webViewLink,parents";

async function getFile(token: string, id: string, retry: boolean) {
    const response = await call(token, `${API}/files/${encodeURIComponent(id)}?fields=${FIELDS}&supportsAllDrives=true`, {}, retry);
    return json<DriveFile>(response);
}

/** One file or folder by id, for the settings dialog. */
export const findFile = async (token: string, id: string) => describeFile(await getFile(token, id, false));

export async function listFiles(token: string, input: { name: string; folderId: string | null; type: DriveType; limit: number }) {
    const clauses = ["trashed = false"];
    if (input.name) clauses.push(`name contains ${quote(input.name)}`);
    if (input.folderId) clauses.push(`${quote(input.folderId)} in parents`);
    if (DRIVE_TYPES[input.type].query) clauses.push(DRIVE_TYPES[input.type].query);
    const query = new URLSearchParams({
        q: clauses.join(" and "),
        orderBy: "modifiedTime desc",
        pageSize: String(input.limit),
        fields: `files(${FIELDS})`,
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
    });
    const body = await json<{ files?: DriveFile[] }>(await call(token, `${API}/files?${query}`, {}, true));
    const files = (body.files ?? []).map(describeFile);
    return { files, count: files.length };
}

/** How each kind of file is turned into text. Undefined means its bytes are downloaded. */
const EXPORTS: Record<string, string> = {
    "application/vnd.google-apps.document": "text/plain",
    // The first sheet only; the Google Sheets step reads the other tabs.
    "application/vnd.google-apps.spreadsheet": "text/csv",
    "application/vnd.google-apps.presentation": "text/plain",
};
const TEXT_TYPES = /^text\/|^application\/(json|xml|x-yaml|yaml|csv|x-sh|javascript|sql|rtf)$|\+(json|xml)$/;
const TEXT_NAMES = /\.(txt|md|markdown|csv|tsv|json|xml|html?|ya?ml|log|sql|ics|vcf)$/i;

export async function readFile(token: string, id: string) {
    const file = await getFile(token, id, true);
    const exportAs = EXPORTS[file.mimeType];
    if (!exportAs) {
        if (file.mimeType === FOLDER) throw new NonRetriableError("That is a folder. Use \"Find files\" to list what is in it.");
        if (file.mimeType.startsWith("application/vnd.google-apps")) throw new NonRetriableError(`Only Google Docs, Sheets and Slides can be read, not ${file.name}.`);
        const readable = file.mimeType === "application/pdf" || TEXT_TYPES.test(file.mimeType) || TEXT_NAMES.test(file.name);
        if (!readable) throw new NonRetriableError(`Only text files, PDFs and Google Docs, Sheets and Slides can be read. ${file.name} is ${file.mimeType}.`);
        if (Number(file.size ?? 0) > MAX_DOWNLOAD_BYTES) throw new NonRetriableError(`${file.name} is larger than 10 MB.`);
    }
    const url = exportAs
        ? `${API}/files/${encodeURIComponent(id)}/export?mimeType=${encodeURIComponent(exportAs)}`
        : `${API}/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`;
    const response = await call(token, url, {}, true);
    const bytes = new Uint8Array(await response.arrayBuffer());

    let content: string;
    if (file.mimeType === "application/pdf") {
        content = await extractResumeText(bytes, MAX_TEXT_CHARS + 1).catch(() => {
            throw new NonRetriableError(`${file.name} could not be read as a PDF. It may be damaged or locked with a password.`);
        });
    } else {
        // Sheets exports start with a byte-order mark; it would otherwise end up in the first column name.
        content = new TextDecoder().decode(bytes).replace(/^\uFEFF/, "");
    }
    return {
        id: file.id,
        name: file.name,
        mimeType: file.mimeType,
        link: describeFile(file).link,
        content: content.slice(0, MAX_TEXT_CHARS),
        truncated: content.length > MAX_TEXT_CHARS,
    };
}

export async function createFile(token: string, input: { name: string; folderId: string | null; format: DriveFormat; content: string }) {
    const format = DRIVE_FORMATS[input.format];
    const name = format.extension && !input.name.toLowerCase().endsWith(format.extension) ? input.name + format.extension : input.name;
    const metadata = { name, mimeType: format.mimeType, ...(input.folderId ? { parents: [input.folderId] } : {}) };
    const boundary = `clockwork-${randomUUID()}`;
    const body = [
        `--${boundary}`, "Content-Type: application/json; charset=UTF-8", "", JSON.stringify(metadata),
        `--${boundary}`, `Content-Type: ${format.upload}; charset=UTF-8`, "", input.content,
        `--${boundary}--`,
    ].join("\r\n");
    const response = await call(token, `${UPLOAD}?uploadType=multipart&supportsAllDrives=true&fields=${FIELDS}`, {
        method: "POST",
        headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
        body,
    });
    return describeFile(await json<DriveFile>(response));
}

export async function createFolder(token: string, input: { name: string; folderId: string | null }) {
    const response = await call(token, `${API}/files?supportsAllDrives=true&fields=${FIELDS}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: input.name, mimeType: FOLDER, ...(input.folderId ? { parents: [input.folderId] } : {}) }),
    });
    return describeFile(await json<DriveFile>(response));
}

export async function shareFile(token: string, input: { id: string; shareWith: "anyone" | "person"; email: string; role: DriveRole; notify: boolean }) {
    const query = new URLSearchParams({ supportsAllDrives: "true", fields: "id" });
    if (input.shareWith === "person") query.set("sendNotificationEmail", String(input.notify));
    await call(token, `${API}/files/${encodeURIComponent(input.id)}/permissions?${query}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input.shareWith === "anyone"
            ? { type: "anyone", role: input.role }
            : { type: "user", role: input.role, emailAddress: input.email }),
    });
    const file = await getFile(token, input.id, false);
    return { id: file.id, name: file.name, link: describeFile(file).link, sharedWith: input.shareWith === "anyone" ? "anyone with the link" : input.email, role: input.role };
}

export async function moveFile(token: string, input: { id: string; folderId: string | null; name: string }) {
    const query = new URLSearchParams({ supportsAllDrives: "true", fields: FIELDS });
    if (input.folderId) {
        const { parents = [] } = await getFile(token, input.id, false);
        // "root" is a nickname; a file's parents are listed by their real ids.
        const folder = input.folderId === "root" ? (await getFile(token, "root", false)).id : input.folderId;
        // A file lives in one folder: add the new one and take it out of the others.
        if (!parents.includes(folder)) {
            query.set("addParents", folder);
            if (parents.length) query.set("removeParents", parents.join(","));
        }
    }
    const response = await call(token, `${API}/files/${encodeURIComponent(input.id)}?${query}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input.name ? { name: input.name } : {}),
    });
    return describeFile(await json<DriveFile>(response));
}

export async function trashFile(token: string, id: string) {
    const response = await call(token, `${API}/files/${encodeURIComponent(id)}?supportsAllDrives=true&fields=${FIELDS}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trashed: true }),
    });
    const file = await json<DriveFile>(response);
    return { id: file.id, name: file.name, trashed: true };
}

export type DriveRequest = {
    operation: DriveOperation;
    name: string;
    fileId: string | null;
    folderId: string | null;
    type: DriveType;
    limit: number;
    format: DriveFormat;
    content: string;
    shareWith: "anyone" | "person";
    email: string;
    role: DriveRole;
    notify: boolean;
};

export function runDriveOperation(token: string, input: DriveRequest) {
    const id = input.fileId ?? "";
    switch (input.operation) {
        case "list": return listFiles(token, input);
        case "read": return readFile(token, id);
        case "create": return createFile(token, input);
        case "folder": return createFolder(token, input);
        case "share": return shareFile(token, { ...input, id });
        case "move": return moveFile(token, { ...input, id });
        case "trash": return trashFile(token, id);
    }
}
