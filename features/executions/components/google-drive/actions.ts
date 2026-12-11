"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getGoogleAccessToken } from "@/features/google/access-token";
import { DRIVE_SCOPE } from "../google-sheets/scope";
import { parseDriveId } from "./config";
import { findFile, listFiles } from "./drive-api";

export type DriveItem = { id: string; name: string; type: string; link: string; modified: string | null; mimeType: string };

/** The signed in user's own Drive token, or why there is none. */
async function ownToken() {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return { error: "Sign in again." };
    try {
        return { token: await getGoogleAccessToken(session.user.id, DRIVE_SCOPE, "Connect Google above to browse your Drive.") };
    } catch (error) {
        return { error: error instanceof Error ? error.message : "Connect Google above to browse your Drive." };
    }
}

const reason = (error: unknown) => error instanceof Error && error.message ? error.message : "Could not reach Google Drive.";

/** Recently changed files or folders in the user's Drive, narrowed by words in the name. */
export async function browseDrive(search: string, kind: "file" | "folder"): Promise<{ items?: DriveItem[]; error?: string }> {
    const { token, error } = await ownToken();
    if (!token) return { error };
    try {
        const { files } = await listFiles(token, { name: search.trim().slice(0, 100), folderId: null, type: kind === "folder" ? "folder" : "any", limit: 25 });
        return { items: files.filter((file) => kind === "folder" || file.mimeType !== "application/vnd.google-apps.folder").slice(0, 8) };
    } catch (error) {
        return { error: reason(error) };
    }
}

/** The name behind a pasted link or id, so the dialog can show which file was chosen. */
export async function getDriveItem(link: string): Promise<{ item?: DriveItem; error?: string }> {
    const id = parseDriveId(link);
    if (!id) return { error: "That is not a Drive link." };
    const { token, error } = await ownToken();
    if (!token) return { error };
    try {
        return { item: await findFile(token, id) };
    } catch (error) {
        return { error: reason(error) };
    }
}
