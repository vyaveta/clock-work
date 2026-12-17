import { verifyLibraryAssetLink } from "@/features/assets/server/public-link";
import { serveAsset } from "@/features/assets/server/serve";
import { getAssetFile } from "@/features/assets/server/store";

type Context = { params: Promise<{ id: string; expires: string; signature: string; name: string }> };

/**
 * An asset through a signed link that stops working (see features/assets/server/public-link.ts). This is what
 * Instagram and other services download from. A video is sent in ranges; a document is saved to disk.
 */
export async function GET(request: Request, { params }: Context) {
    const { id, expires, signature } = await params;
    if (!verifyLibraryAssetLink(id, expires, signature)) return new Response("This link has expired.", { status: 403 });
    const file = await getAssetFile(id);
    if (!file) return new Response("Not found.", { status: 404 });
    return serveAsset(request, file, { cache: "private, no-store", download: file.kind === "document" });
}

export const HEAD = GET;
