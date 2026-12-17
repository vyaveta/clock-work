import { LONGEST_SIDE, MAX_IMAGE_BYTES, MAX_THUMB_BYTES, THUMB_SIDE } from "./limits";

/**
 * Gets a picture ready in the browser before it is sent: a JPEG (what Instagram takes) no bigger than
 * the limit, and a small thumbnail for lists. Drawing it afresh also drops what a camera adds to a file,
 * such as where the photo was taken. A transparent picture gets a white background.
 */

/** Longest side and JPEG quality to try, in order, until the picture is small enough. */
const ATTEMPTS = [[LONGEST_SIDE, 0.9], [LONGEST_SIDE, 0.8], [1600, 0.78], [1280, 0.72], [1024, 0.7]] as const;

/** A guard against a file that would need a huge amount of memory to open. */
const LARGEST_INPUT_BYTES = 60 * 1024 * 1024;

const encode = (canvas: HTMLCanvasElement, type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

function draw(bitmap: ImageBitmap, side: number) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not resize the picture.");
    // JPEG has no transparency, which would come out black without a background.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
}

export type PreparedImage = { picture: File; thumb: File | null; name: string };

export async function prepareImage(file: File): Promise<PreparedImage> {
    const label = file.name || "The picture";
    const name = file.name.replace(/\.[^.]+$/, "").trim() || "Picture";
    if (file.size > LARGEST_INPUT_BYTES) throw new Error(`${label} is over 60 MB. Choose a smaller picture.`);

    const bitmap = await createImageBitmap(file).catch(() => {
        throw new Error(`${label} is not a picture this browser can read. Try a JPEG or PNG.`);
    });
    try {
        let picture: Blob | null = null;
        for (const [side, quality] of ATTEMPTS) {
            const blob = await encode(draw(bitmap, side), "image/jpeg", quality);
            if (blob && blob.size <= MAX_IMAGE_BYTES) {
                picture = blob;
                break;
            }
        }
        if (!picture) throw new Error(`${label} is too large even after shrinking. Crop it and try again.`);

        // WebP is smaller; a browser that cannot write it hands back a PNG, so JPEG is used there.
        const small = draw(bitmap, THUMB_SIDE);
        let thumb = await encode(small, "image/webp", 0.72);
        if (thumb?.type !== "image/webp") thumb = await encode(small, "image/jpeg", 0.72);

        return {
            name,
            picture: new File([picture], `${name}.jpg`, { type: "image/jpeg" }),
            // Without a thumbnail the full picture is shown in lists.
            thumb: thumb && thumb.size <= MAX_THUMB_BYTES ? new File([thumb], `${name}-thumb`, { type: thumb.type }) : null,
        };
    } finally {
        bitmap.close();
    }
}
