import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { AssetError } from "@/features/assets/server/db";
import { startUpload } from "@/features/assets/server/uploads";

/**
 * Starts adding a video, which is sent in parts (see features/assets/server/uploads.ts). The details are checked and
 * room is kept, and the answer says how big each part is.
 */
export async function POST(request: Request) {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return Response.json({ error: "Sign in to add files." }, { status: 401 });
    const refused = await refuseHidden(session.user.id, "/assets");
    if (refused) return refused;

    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return Response.json({ error: "The video's details are missing." }, { status: 400 });

    try {
        const started = await startUpload(session.user.id, {
            name: typeof body.name === "string" ? body.name : "",
            caption: typeof body.caption === "string" ? body.caption : "",
            folderId: typeof body.folderId === "string" && body.folderId ? body.folderId : null,
            sizeBytes: Number(body.sizeBytes),
            durationSeconds: Number(body.durationSeconds),
            width: Number(body.width),
            height: Number(body.height),
        });
        return Response.json(started);
    } catch (error) {
        if (error instanceof AssetError) return Response.json({ error: error.message }, { status: error.status });
        throw error;
    }
}
