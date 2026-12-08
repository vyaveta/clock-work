import { AVATAR_SIZE } from "../limits"

export const AVATAR_ACCEPT = "image/png,image/jpeg,image/webp,image/gif"
const MAX_FILE_BYTES = 15 * 1024 * 1024

/**
 * Crops the middle square of a picture and shrinks it to AVATAR_SIZE, in the browser,
 * so only a few kilobytes are saved. WebP where the browser can make it, JPEG otherwise.
 */
export async function toAvatarDataUrl(file: File): Promise<string> {
    if (!AVATAR_ACCEPT.split(",").includes(file.type)) throw new Error("Choose a PNG, JPEG, WebP or GIF image.")
    if (file.size > MAX_FILE_BYTES) throw new Error("Choose an image under 15 MB.")

    let bitmap: ImageBitmap
    try {
        bitmap = await createImageBitmap(file)
    } catch {
        throw new Error("Could not read that image. Try another one.")
    }

    const canvas = document.createElement("canvas")
    canvas.width = AVATAR_SIZE
    canvas.height = AVATAR_SIZE
    const context = canvas.getContext("2d")
    if (!context) {
        bitmap.close()
        throw new Error("Your browser could not resize the image.")
    }

    const side = Math.min(bitmap.width, bitmap.height)
    // Transparent parts become white, the same in WebP and JPEG.
    context.fillStyle = "#ffffff"
    context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE)
    context.imageSmoothingQuality = "high"
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE)
    bitmap.close()

    const webp = canvas.toDataURL("image/webp", 0.86)
    return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.86)
}
