import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { MAX_THUMB_BYTES } from "@/features/assets/lib/limits";
import { AssetError } from "@/features/assets/server/db";
import { cancelUpload, finishUpload } from "@/features/assets/server/uploads";

type Context = { params: Promise<{ id: string }> };

/** Finishes adding a video once every part is sent. The form may carry a `thumb`: a frame from the video. */
export async function POST(request: Request, { params }: Context) {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return Response.json({ error: "Sign in to add files." }, { status: 401 });
    const refused = await refuseHidden(session.user.id, "/assets");
    if (refused) return refused;

    const { id } = await params;
    const form = await request.formData().catch(() => null);
    const thumb = form?.get("thumb");
    try {
        const asset = await finishUpload(
            session.user.id,
            id,
            thumb instanceof File && thumb.size > 0 && thumb.size <= MAX_THUMB_BYTES ? new Uint8Array(await thumb.arrayBuffer()) : null,
        );
        return Response.json({ id: asset.id, name: asset.name, kind: asset.kind });
    } catch (error) {
        if (error instanceof AssetError) return Response.json({ error: error.message }, { status: error.status });
        throw error;
    }
}

/** Gives up on a video that was started: what was sent is thrown away. */
export async function DELETE(_request: Request, { params }: Context) {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return Response.json({ error: "Sign in to add files." }, { status: 401 });
    const refused = await refuseHidden(session.user.id, "/assets");
    if (refused) return refused;
    await cancelUpload(session.user.id, (await params).id);
    return new Response(null, { status: 204 });
}
