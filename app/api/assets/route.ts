import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { MAX_DOCUMENT_BYTES, MAX_IMAGE_BYTES, MAX_THUMB_BYTES, megabytes } from "@/features/assets/lib/limits";
import { AssetError, addFile } from "@/features/assets/server/store";

/**
 * Adds a picture or a document to the signed-in person's assets, in one request. The browser has already shrunk a
 * picture to a JPEG and made a thumbnail (see features/assets/lib/prepare-image.ts); everything is checked again
 * here, by what the bytes are. A video is far bigger, so it is sent in parts to /api/assets/uploads instead.
 */
export async function POST(request: Request) {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return Response.json({ error: "Sign in to add files." }, { status: 401 });
    const refused = await refuseHidden(session.user.id, "/assets");
    if (refused) return refused;

    const form = await request.formData().catch(() => null);
    const kind = form?.get("kind") === "document" ? "document" : "image";
    // "image" is what this field was called when only pictures could be added.
    const file = form?.get("file") ?? form?.get("image");
    if (!(file instanceof File) || file.size === 0) return Response.json({ error: "Choose a file to add." }, { status: 400 });
    const limit = kind === "document" ? MAX_DOCUMENT_BYTES : MAX_IMAGE_BYTES;
    if (file.size > limit) {
        return Response.json({ error: `The ${kind === "document" ? "document" : "picture"} is ${megabytes(file.size)}, over the ${megabytes(limit)} limit.` }, { status: 413 });
    }
    const thumb = form?.get("thumb");
    const name = form?.get("name");
    const caption = form?.get("caption");
    const folderId = form?.get("folderId");

    try {
        const asset = await addFile(session.user.id, {
            kind,
            name: typeof name === "string" && name.trim() ? name : file.name.replace(/\.[^.]+$/, ""),
            caption: typeof caption === "string" ? caption : "",
            folderId: typeof folderId === "string" && folderId ? folderId : null,
            fileName: file.name,
            content: new Uint8Array(await file.arrayBuffer()),
            thumb: thumb instanceof File && thumb.size > 0 && thumb.size <= MAX_THUMB_BYTES ? new Uint8Array(await thumb.arrayBuffer()) : null,
        });
        return Response.json({ id: asset.id, name: asset.name, kind: asset.kind });
    } catch (error) {
        if (error instanceof AssetError) return Response.json({ error: error.message }, { status: error.status });
        throw error;
    }
}
