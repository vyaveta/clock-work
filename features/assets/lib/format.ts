import { extensionOf } from "./kinds";
import { instagramFit, instagramVideoFit } from "./image-info";
import type { Asset } from "../types";

/** "412 KB" or "3.2 MB". */
export const formatSize = (bytes: number) =>
    bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

/** "1080 × 1350", or an empty string for a file that has no size in pixels. */
export const formatDimensions = (asset: Pick<Asset, "width" | "height">) => (asset.width && asset.height ? `${asset.width} × ${asset.height}` : "");

/** "0:42" or "1:05". */
export function formatDuration(seconds: number) {
    const whole = Math.max(0, Math.round(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** "PDF", "DOCX", "MP4": what the file is, for a label. */
export const formatLabel = (asset: Pick<Asset, "mimeType">) => extensionOf(asset.mimeType).toUpperCase();

/** What a card says under the name: "1080 × 1350 · 412 KB", "0:42 · 1080 × 1920 · 8.2 MB" or "PDF · 212 KB". */
export function describeAsset(asset: Pick<Asset, "kind" | "width" | "height" | "durationSeconds" | "sizeBytes" | "mimeType">) {
    const parts: string[] = [];
    if (asset.kind === "document") parts.push(formatLabel(asset));
    if (asset.kind === "video" && asset.durationSeconds !== null) parts.push(formatDuration(asset.durationSeconds));
    const dimensions = formatDimensions(asset);
    if (dimensions) parts.push(dimensions);
    parts.push(formatSize(asset.sizeBytes));
    return parts.join(" · ");
}

/**
 * Why Instagram would turn a picture or a video down, or null when it takes it (or it is not meant for Instagram).
 * Worked out from the details, so it needs no extra storage.
 */
export function instagramProblem(asset: Pick<Asset, "kind" | "width" | "height" | "sizeBytes" | "mimeType" | "durationSeconds">) {
    if (asset.kind === "document") return null;
    const fit = asset.kind === "video"
        ? instagramVideoFit(asset)
        : instagramFit({ width: asset.width ?? 0, height: asset.height ?? 0, sizeBytes: asset.sizeBytes });
    return fit.ok ? null : fit.message;
}
