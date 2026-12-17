import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getOwnedUploadedFile } from "@/features/files/server/store";

type Context = { params: Promise<{ id: string }> };

/**
 * The kinds of picture served here. Not "any image": an SVG can carry a script, and this address is on the
 * app's own site.
 */
const PICTURE_TYPES = /^image\/(jpeg|png|webp|gif|avif|bmp)$/i;

/**
 * An uploaded picture, for the account that uploaded it. The post steps use it to show the picture in
 * their preview. Other files (PDFs, documents, SVGs) are never served here.
 */
export async function GET(_request: Request, { params }: Context) {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return new Response(null, { status: 401 });

    const { id } = await params;
    const file = await getOwnedUploadedFile(session.user.id, id);
    if (!file || !PICTURE_TYPES.test(file.mimeType)) return new Response(null, { status: 404 });

    return new Response(Buffer.from(file.content), {
        headers: {
            "Content-Type": file.mimeType.toLowerCase(),
            "Content-Length": String(file.content.byteLength),
            // A file never changes once uploaded, so the browser may keep it for a while.
            "Cache-Control": "private, max-age=3600",
            "X-Content-Type-Options": "nosniff",
            // If the address is ever opened on its own, nothing in the file may run.
            "Content-Security-Policy": "default-src 'none'; sandbox",
        },
    });
}
