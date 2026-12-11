// Settings of the Google Drive step, shared by the editor, the runner and the history.

export const DRIVE_OPERATIONS = {
    list: "Find files",
    read: "Read a file",
    create: "Create a file",
    folder: "Create a folder",
    share: "Share a file",
    move: "Move or rename",
    trash: "Move to trash",
} as const;
export type DriveOperation = keyof typeof DRIVE_OPERATIONS;

/** What "Find files" can be limited to, with the Drive search clause for each. */
export const DRIVE_TYPES = {
    any: { label: "Anything", query: "" },
    document: { label: "Google Docs", query: "mimeType = 'application/vnd.google-apps.document'" },
    spreadsheet: { label: "Google Sheets", query: "mimeType = 'application/vnd.google-apps.spreadsheet'" },
    presentation: { label: "Google Slides", query: "mimeType = 'application/vnd.google-apps.presentation'" },
    pdf: { label: "PDFs", query: "mimeType = 'application/pdf'" },
    image: { label: "Images", query: "mimeType contains 'image/'" },
    folder: { label: "Folders", query: "mimeType = 'application/vnd.google-apps.folder'" },
} as const;
export type DriveType = keyof typeof DRIVE_TYPES;

/** What "Create a file" can make: the type Drive stores, the type of the text sent, and the file ending. */
export const DRIVE_FORMATS = {
    doc: { label: "Google Doc", mimeType: "application/vnd.google-apps.document", upload: "text/markdown", extension: "" },
    sheet: { label: "Google Sheet (from CSV)", mimeType: "application/vnd.google-apps.spreadsheet", upload: "text/csv", extension: "" },
    txt: { label: "Text file (.txt)", mimeType: "text/plain", upload: "text/plain", extension: ".txt" },
    md: { label: "Markdown file (.md)", mimeType: "text/markdown", upload: "text/markdown", extension: ".md" },
    csv: { label: "CSV file (.csv)", mimeType: "text/csv", upload: "text/csv", extension: ".csv" },
    json: { label: "JSON file (.json)", mimeType: "application/json", upload: "application/json", extension: ".json" },
    html: { label: "Web page (.html)", mimeType: "text/html", upload: "text/html", extension: ".html" },
} as const;
export type DriveFormat = keyof typeof DRIVE_FORMATS;

export const DRIVE_ROLES = { reader: "Can view", commenter: "Can comment", writer: "Can edit" } as const;
export type DriveRole = keyof typeof DRIVE_ROLES;

export const MAX_FILES = 100;
/** Longest text "Read a file" returns, and "Create a file" accepts. */
export const MAX_TEXT_CHARS = 200_000;

export type GoogleDriveData = {
    variableName: string;
    operation: DriveOperation;
    /** Find: words in the name. Create: the new file or folder's name. Move: a new name, if wanted. */
    name: string;
    /** A file's link or id (read, share, move, trash). */
    driveFile: string;
    /** A folder's link or id: where to look, or where to put things. Empty means anywhere (find) or My Drive. */
    driveFolder: string;
    type: DriveType;
    limit: number;
    format: DriveFormat;
    content: string;
    shareWith: "anyone" | "person";
    email: string;
    role: DriveRole;
    notify: boolean;
};

const oneOf = <T extends object>(value: unknown, options: T, fallback: keyof T) =>
    typeof value === "string" && Object.hasOwn(options, value) ? value as keyof T : fallback;
const text = (value: unknown) => typeof value === "string" ? value : "";

/** Saved node data, with defaults for anything missing or unknown. */
export function toGoogleDriveData(data?: Partial<GoogleDriveData> | Record<string, unknown>): GoogleDriveData {
    const raw = (data ?? {}) as Record<string, unknown>;
    const limit = Number(raw.limit ?? 20);
    return {
        variableName: typeof raw.variableName === "string" ? raw.variableName : "drive",
        operation: oneOf(raw.operation, DRIVE_OPERATIONS, "list"),
        name: text(raw.name),
        driveFile: text(raw.driveFile),
        driveFolder: text(raw.driveFolder),
        type: oneOf(raw.type, DRIVE_TYPES, "any"),
        limit: Number.isInteger(limit) ? Math.min(Math.max(limit, 1), MAX_FILES) : 20,
        format: oneOf(raw.format, DRIVE_FORMATS, "doc"),
        content: text(raw.content),
        shareWith: raw.shareWith === "person" ? "person" : "anyone",
        email: text(raw.email),
        role: oneOf(raw.role, DRIVE_ROLES, "reader"),
        notify: raw.notify !== false,
    };
}

export const NEEDS_FILE: DriveOperation[] = ["read", "share", "move", "trash"];
export const NEEDS_NAME: DriveOperation[] = ["create", "folder"];

/** What is missing before the step can run, if anything. */
export function driveProblem(data: GoogleDriveData): { field: keyof GoogleDriveData; message: string } | null {
    if (NEEDS_FILE.includes(data.operation) && !data.driveFile.trim()) return { field: "driveFile", message: "Choose a file, or paste its link." };
    if (NEEDS_NAME.includes(data.operation) && !data.name.trim()) return { field: "name", message: "Give it a name." };
    if (data.operation === "share" && data.shareWith === "person" && !data.email.trim()) return { field: "email", message: "Enter their email address." };
    if (data.operation === "move" && !data.name.trim() && !data.driveFolder.trim()) return { field: "driveFolder", message: "Choose a folder to move to, or type a new name." };
    if (data.operation === "create" && data.content.length > MAX_TEXT_CHARS) return { field: "content", message: `Keep the text under ${MAX_TEXT_CHARS.toLocaleString("en-US")} characters.` };
    return null;
}

/**
 * The id in a Drive, Docs, Sheets or Slides link, a bare id, or "root" for the top of My Drive.
 * Null when the text is neither.
 */
export function parseDriveId(input: string) {
    const value = input.trim();
    if (!value) return null;
    if (value === "root" || /\/drive(?:\/u\/\d+)?\/my-drive\/?(?:[?#]|$)/.test(value)) return "root";
    return value.match(/\/(?:d|folders)\/([A-Za-z0-9_-]{10,})/)?.[1]
        ?? value.match(/[?&]id=([A-Za-z0-9_-]{10,})/)?.[1]
        ?? (/^[A-Za-z0-9_-]{10,}$/.test(value) ? value : null);
}

/** The line under the node on the canvas. */
export function describeGoogleDrive(data: GoogleDriveData) {
    if (driveProblem(data)) return "";
    const label = DRIVE_OPERATIONS[data.operation];
    if (data.operation === "list") return data.name.trim() ? `${label} · "${data.name.trim()}"` : label;
    if (data.operation === "create" || data.operation === "folder") return `${label} · ${data.name.trim()}`;
    return label;
}

/** What each operation hands to later steps, below the result name. */
export const DRIVE_OUTPUTS: Record<DriveOperation, [path: string, description: string][]> = {
    list: [["files", "Matching files, each with id, name, type, link and modified"], ["count", "How many were found"], ["files.[0].id", "The first (newest) file's id"]],
    read: [["content", "The file's text"], ["name", "File name"], ["id", "File id"], ["link", "Link to open it"]],
    create: [["id", "The new file's id"], ["link", "Link to open it"], ["name", "File name"]],
    folder: [["id", "The new folder's id"], ["link", "Link to open it"]],
    share: [["link", "Link to the shared file"], ["id", "File id"]],
    move: [["id", "File id"], ["name", "Its name now"], ["link", "Link to open it"]],
    trash: [["id", "File id"], ["name", "File name"]],
};
