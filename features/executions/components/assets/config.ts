import { resultNameProblem, textOf } from "@/features/chat/rules";
import { ASSET_KINDS, type AssetKind } from "@/features/assets/lib/kinds";
import type { PickKind, PickMode } from "@/features/assets/types";

/**
 * Assets settings, shared by the dialog, the canvas card and the run. This step began as "Image storage", so settings
 * saved then (`imageId`, `imageName`, no `kind` or `action`) still read correctly. Written up in
 * documentation/ASSETS_AND_APIFY_NODES.md.
 */
export type AssetsAction = "pick" | "delete";

/** What to delete: one asset chosen here, or whichever an earlier step names. */
export type DeleteTarget = "chosen" | "earlier";

export type AssetsData = {
    variableName: string
    /** Pick an asset for later steps to use, or delete one. */
    action: AssetsAction
    /** Which asset: the first one not used yet, any at random, or one chosen asset. */
    mode: PickMode
    /** What to pick from. */
    kind: PickKind
    /** Only this folder, or "" for every folder. The name is kept so the canvas can show it. */
    folderId: string
    folderName: string
    /** The asset to take (for "one chosen") or to delete (for "chosen"). Its name is kept for the canvas and for a deleted one. */
    assetId: string
    assetName: string
    /** Counts the pick as a use. "Next unused" always does: it could not move on otherwise. */
    markUsed: boolean
    /** When "next unused" has used every asset: begin again, instead of stopping the workflow. */
    startOver: boolean
    /** Only assets Instagram takes as they are (a JPEG, 4:5 to 1.91:1, at least 320 pixels wide, or an MP4 or MOV of 3 seconds or more). */
    instagramOnly: boolean
    deleteTarget: DeleteTarget
    /** For deleting "earlier": the asset's ID, written like {{image.id}} so it comes from an earlier Assets step. */
    deleteTemplate: string
}

/** The result name the dialog starts from, by what the step does. */
export const defaultVariableName = (action: AssetsAction, kind: PickKind) =>
    action === "delete" ? "deleted" : kind === "any" ? "asset" : kind === "document" ? "document" : kind;

export const DEFAULT_ASSETS: AssetsData = {
    variableName: "image",
    action: "pick",
    mode: "next",
    kind: "image",
    folderId: "",
    folderName: "",
    assetId: "",
    assetName: "",
    markUsed: true,
    startOver: false,
    instagramOnly: true,
    deleteTarget: "earlier",
    deleteTemplate: "",
};

export const PICK_MODES: PickMode[] = ["next", "random", "specific"];
export const PICK_KINDS: PickKind[] = ["any", ...ASSET_KINDS];

/** A step's saved settings, with anything missing or of the wrong kind replaced by the default. */
export function toAssetsData(raw: unknown): AssetsData {
    const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const action: AssetsAction = data.action === "delete" ? "delete" : "pick";
    const kind = PICK_KINDS.includes(data.kind as PickKind) ? data.kind as PickKind : DEFAULT_ASSETS.kind;
    return {
        variableName: textOf(data.variableName, defaultVariableName(action, kind)),
        action,
        mode: PICK_MODES.includes(data.mode as PickMode) ? data.mode as PickMode : DEFAULT_ASSETS.mode,
        kind,
        folderId: textOf(data.folderId).trim(),
        folderName: textOf(data.folderName),
        assetId: textOf(data.assetId ?? data.imageId).trim(),
        assetName: textOf(data.assetName ?? data.imageName),
        markUsed: data.markUsed !== false,
        startOver: data.startOver === true,
        instagramOnly: data.instagramOnly !== false,
        deleteTarget: data.deleteTarget === "chosen" ? "chosen" : "earlier",
        deleteTemplate: textOf(data.deleteTemplate),
    };
}

export type AssetsField = "variableName" | "assetId" | "deleteTemplate";

/** What an asset's ID looks like. */
export const ASSET_ID = /^[0-9a-f]{24}$/i;

/** The first thing wrong with a step's settings, or null. Used by the dialog and by the run. */
export function assetsProblem(data: AssetsData): { field: AssetsField; message: string } | null {
    const name = resultNameProblem(data.variableName);
    if (name) return { field: "variableName", message: name };
    if (data.action === "pick" && data.mode === "specific" && !ASSET_ID.test(data.assetId)) return { field: "assetId", message: "Choose the asset to use." };
    if (data.action === "delete") {
        if (data.deleteTarget === "chosen" && !ASSET_ID.test(data.assetId)) return { field: "assetId", message: "Choose the asset to delete." };
        if (data.deleteTarget === "earlier" && !data.deleteTemplate.trim()) return { field: "deleteTemplate", message: "Say which asset to delete, for example {{image.id}} from an earlier Assets step." };
    }
    return null;
}

/** What later steps can read from a pick. */
export const PICK_FIELDS: [path: string, description: string][] = [
    ["url", "Web address of the asset. Put it in a post's image or video link"],
    ["caption", "The caption saved with it (empty if it has none)"],
    ["name", "Its name"],
    ["id", "Its ID in your assets. A later Assets step can delete it with this"],
    ["kind", "image, video or document"],
    ["mimeType", "What the file is, such as image/jpeg or video/mp4"],
    ["width", "Width in pixels (pictures and videos)"],
    ["height", "Height in pixels (pictures and videos)"],
    ["durationSeconds", "Length in seconds (videos)"],
    ["sizeBytes", "Size in bytes"],
    ["folder", "The name of its folder (empty if it is in none)"],
    ["timesUsed", "How many times it has been picked, this time included"],
    ["remaining", "Assets not used yet, after this one"],
    ["total", "Assets this step could pick from"],
    ["restarted", "true when every asset had been used and the step started over"],
    ["public", "true when the address works from the internet, which Instagram needs"],
    ["expiresAt", "When the web address stops working"],
];

/** What later steps can read from a delete. */
export const DELETE_FIELDS: [path: string, description: string][] = [
    ["deleted", "true when it was deleted now, false when it was already gone"],
    ["id", "The ID of the asset"],
    ["name", "Its name"],
    ["kind", "image, video or document"],
];

/** Kept for places that show a pick's fields. */
export const ASSETS_FIELDS = PICK_FIELDS;

export const assetsFields = (data: Pick<AssetsData, "action">) => (data.action === "delete" ? DELETE_FIELDS : PICK_FIELDS);

const KIND_WORDS: Record<PickKind, { one: string; many: string }> = {
    any: { one: "asset", many: "assets" },
    image: { one: "picture", many: "pictures" },
    video: { one: "video", many: "videos" },
    document: { one: "document", many: "documents" },
};

export const kindWords = (kind: PickKind | AssetKind) => KIND_WORDS[kind];

export const modeLabel = (mode: PickMode, kind: PickKind) => {
    const { one } = kindWords(kind);
    return mode === "next" ? `Next unused ${one}` : mode === "random" ? `Random ${one}` : `One chosen ${one}`;
};

/** The line under the step on the canvas. */
export function describeAssets(data: AssetsData) {
    if (assetsProblem(data)) return "Double-click to set up";
    if (data.action === "delete") {
        return data.deleteTarget === "chosen" ? `Delete ${data.assetName || "a chosen asset"}` : "Delete an asset from an earlier step";
    }
    if (data.mode === "specific") return data.assetName || modeLabel("specific", data.kind);
    return `${modeLabel(data.mode, data.kind)}${data.folderName ? ` · ${data.folderName}` : ""}`;
}
