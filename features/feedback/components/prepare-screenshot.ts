import { MAX_SCREENSHOT_BYTES } from "../limits";

/** Longest side and quality to try, in order, until the picture is small enough. */
const ATTEMPTS = [[1920, 0.9], [1920, 0.75], [1280, 0.75], [960, 0.7]] as const;

const encode = (canvas: HTMLCanvasElement, type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/**
 * Shrinks a picture in the browser before it is sent. Drawing it afresh also drops what a camera
 * adds to a file, such as where the photo was taken.
 */
export async function prepareScreenshot(file: File): Promise<File> {
    const name = file.name || "The picture";
    const bitmap = await createImageBitmap(file).catch(() => {
        throw new Error(`${name} isn't a picture this browser can read.`);
    });
    try {
        for (const [side, quality] of ATTEMPTS) {
            const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            const context = canvas.getContext("2d")!;
            // JPEG has no transparency, which would come out black without a background.
            context.fillStyle = "#fff";
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

            // A browser that can't write WebP hands back a PNG instead, so use JPEG there.
            let blob = await encode(canvas, "image/webp", quality);
            if (blob?.type !== "image/webp") blob = await encode(canvas, "image/jpeg", quality);
            if (blob && blob.size <= MAX_SCREENSHOT_BYTES) {
                return new File([blob], blob.type === "image/webp" ? "screenshot.webp" : "screenshot.jpg", { type: blob.type });
            }
        }
        throw new Error(`${name} is too large even after shrinking. Crop it and try again.`);
    } finally {
        bitmap.close();
    }
}
