import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { UPLOAD_CHUNK_BYTES } from "@/features/assets/lib/limits";
import { AssetError } from "@/features/assets/server/db";
import { receivePart } from "@/features/assets/server/uploads";

type Context = { params: Promise<{ id: string; index: string }> };

/** One part of a video: the request body is the bytes themselves. Sending a part again replaces it. */
export async function PUT(request: Request, { params }: Context) {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return Response.json({ error: "Sign in to add files." }, { status: 401 });
    const refused = await refuseHidden(session.user.id, "/assets");
    if (refused) return refused;

    const declared = Number(request.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > UPLOAD_CHUNK_BYTES) return Response.json({ error: "That part is too big." }, { status: 413 });
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength > UPLOAD_CHUNK_BYTES) return Response.json({ error: "That part is too big." }, { status: 413 });

    const { id, index } = await params;
    try {
        return Response.json(await receivePart(session.user.id, id, Number(index), bytes));
    } catch (error) {
        if (error instanceof AssetError) return Response.json({ error: error.message }, { status: error.status });
        throw error;
    }
}
