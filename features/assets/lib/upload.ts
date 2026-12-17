import type { PreparedVideo } from "./prepare-video";

/**
 * Sends a video to the app in parts, because one request can only carry about 4.5 MB on common hosting. Start, one
 * call per part (a part that fails is tried again), finish. If it fails, what was sent is thrown away.
 */

async function readError(response: Response, fallback: string) {
    const answer = await response.json().catch(() => ({})) as { error?: string };
    return answer.error || fallback;
}

/** A refusal that sending the part again cannot fix. */
class Refused extends Error {}

async function sendPart(uploadId: string, index: number, part: Blob) {
    let last: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const response = await fetch(`/api/assets/uploads/${uploadId}/${index}`, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: part });
            if (response.ok) return;
            const message = await readError(response, "A part of the video could not be sent.");
            // Only a busy or failing server is worth another try.
            if (response.status < 500 && response.status !== 408 && response.status !== 429) throw new Refused(message);
            last = new Error(message);
        } catch (error) {
            if (error instanceof Refused) throw error;
            last = error;
        }
        await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
    }
    throw last instanceof Error ? last : new Error("A part of the video could not be sent. Check your connection and try again.");
}

export async function uploadVideo(video: PreparedVideo, options: { folderId: string | null; onProgress?: (fraction: number) => void }): Promise<{ id: string; name: string }> {
    const started = await fetch("/api/assets/uploads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            name: video.name,
            folderId: options.folderId,
            sizeBytes: video.file.size,
            durationSeconds: video.durationSeconds,
            width: video.width,
            height: video.height,
        }),
    });
    if (!started.ok) throw new Error(await readError(started, "The video could not be added."));
    const { uploadId, chunkSize, chunkCount } = await started.json() as { uploadId: string; chunkSize: number; chunkCount: number };

    try {
        for (let index = 0; index < chunkCount; index++) {
            await sendPart(uploadId, index, video.file.slice(index * chunkSize, (index + 1) * chunkSize));
            options.onProgress?.((index + 1) / chunkCount);
        }
        const body = new FormData();
        if (video.thumb) body.set("thumb", video.thumb);
        const finished = await fetch(`/api/assets/uploads/${uploadId}`, { method: "POST", body });
        if (!finished.ok) throw new Error(await readError(finished, "The video could not be added."));
        return await finished.json() as { id: string; name: string };
    } catch (error) {
        // Best effort: the server also clears an upload that was never finished.
        void fetch(`/api/assets/uploads/${uploadId}`, { method: "DELETE" }).catch(() => undefined);
        throw error;
    }
}
