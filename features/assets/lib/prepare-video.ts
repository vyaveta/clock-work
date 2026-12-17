import { MAX_THUMB_BYTES, MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS, THUMB_SIDE, megabytes } from "./limits";

/**
 * Reads a video in the browser before it is sent: how long it is, how big the picture is, and one frame to show in
 * lists. The video itself is sent as it is. The browser has to be able to play it for this to work, which is also why
 * a video that fails here would not post anywhere either (an MP4 with H.264 plays everywhere).
 */

export type PreparedVideo = {
    file: File;
    name: string;
    durationSeconds: number;
    width: number;
    height: number;
    /** A frame from near the start, or null when one could not be drawn: the list then shows an icon. */
    thumb: File | null;
};

const encode = (canvas: HTMLCanvasElement, type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

const waitFor = (video: HTMLVideoElement, event: "loadedmetadata" | "seeked", problem: string, ms: number) =>
    new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(problem)), ms);
        video.addEventListener(event, () => { clearTimeout(timer); resolve(); }, { once: true });
        video.addEventListener("error", () => { clearTimeout(timer); reject(new Error(problem)); }, { once: true });
    });

async function frameOf(video: HTMLVideoElement, duration: number, name: string): Promise<File | null> {
    const seeked = waitFor(video, "seeked", "The video could not show a frame.", 8000);
    video.currentTime = Math.min(1, duration / 2);
    await seeked;
    const scale = Math.min(1, THUMB_SIDE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    // WebP is smaller; a browser that cannot write it hands back a PNG, so JPEG is used there.
    let blob = await encode(canvas, "image/webp", 0.72);
    if (blob?.type !== "image/webp") blob = await encode(canvas, "image/jpeg", 0.72);
    return blob && blob.size <= MAX_THUMB_BYTES ? new File([blob], `${name}-thumb`, { type: blob.type }) : null;
}

export async function prepareVideo(file: File): Promise<PreparedVideo> {
    const label = file.name || "The video";
    const name = file.name.replace(/\.[^.]+$/, "").trim() || "Video";
    if (file.size > MAX_VIDEO_BYTES) throw new Error(`${label} is ${megabytes(file.size)}. A short video can be up to ${megabytes(MAX_VIDEO_BYTES)}.`);

    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    video.playsInline = true;
    try {
        const loaded = waitFor(video, "loadedmetadata", `${label} is not a video this browser can read. Try an MP4 (H.264) video.`, 15000);
        video.src = url;
        await loaded;
        const duration = video.duration;
        if (!Number.isFinite(duration) || duration <= 0) throw new Error(`The length of ${label} could not be read.`);
        if (duration > MAX_VIDEO_SECONDS + 0.5) throw new Error(`${label} is ${Math.round(duration)} seconds long. A short video can be up to ${MAX_VIDEO_SECONDS} seconds.`);
        if (!video.videoWidth || !video.videoHeight) throw new Error(`${label} has no picture. Choose a video, not only sound.`);
        const thumb = await frameOf(video, duration, name).catch(() => null);
        return { file, name, durationSeconds: Math.round(duration * 10) / 10, width: video.videoWidth, height: video.videoHeight, thumb };
    } finally {
        video.removeAttribute("src");
        video.load();
        URL.revokeObjectURL(url);
    }
}
