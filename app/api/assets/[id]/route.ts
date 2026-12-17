import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { serveAsset } from "@/features/assets/server/serve";
import { getAssetFile, getAssetThumb } from "@/features/assets/server/store";

type Context = { params: Promise<{ id: string }> };

/**
 * An asset from the signed-in person's assets. `?size=thumb` is the small picture used in lists. A video is sent in
 * ranges, so it can be played and skipped through; a document is always saved to disk, never opened in the page.
 */
export async function GET(request: Request, { params }: Context) {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return new Response(null, { status: 401 });

    const { id } = await params;
    if (new URL(request.url).searchParams.get("size") === "thumb") {
        const thumb = await getAssetThumb(session.user.id, id);
        if (!thumb) return new Response(null, { status: 404 });
        return new Response(request.method === "HEAD" ? null : Buffer.from(thumb.content), {
            headers: {
                "Content-Type": thumb.type,
                "Content-Length": String(thumb.content.byteLength),
                "Cache-Control": "private, max-age=3600",
                "X-Content-Type-Options": "nosniff",
            },
        });
    }

    const file = await getAssetFile(id, session.user.id);
    if (!file) return new Response(null, { status: 404 });
    // The bytes of an asset never change once stored, so the browser may keep them for a while.
    return serveAsset(request, file, { cache: "private, max-age=3600", download: file.kind === "document" });
}

export const HEAD = GET;
