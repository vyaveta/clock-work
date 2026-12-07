import { getUploadedFileById } from "@/features/files/server/store";
import { verifyPublicFileLink } from "@/features/files/server/public-link";

type Context = { params: Promise<{ id: string; expires: string; signature: string; name: string }> };

/** Serves an uploaded image through a signed, expiring link (used so Instagram can download it). */
export async function GET(_request: Request, { params }: Context) {
    const { id, expires, signature } = await params;
    if (!verifyPublicFileLink(id, expires, signature)) return new Response("This link has expired.", { status: 403 });
    const file = await getUploadedFileById(id);
    if (!file || !file.mimeType.startsWith("image/")) return new Response("Not found.", { status: 404 });
    return new Response(Buffer.from(file.content), {
        headers: {
            "Content-Type": file.mimeType,
            "Content-Length": String(file.content.byteLength),
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    });
}
