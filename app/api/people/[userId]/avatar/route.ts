import { headers } from "next/headers";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import { isProfilePublic } from "@/features/explore/server/public-data";

const PHOTO = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

/**
 * A user's uploaded photo, for Explore and profile pages. Only signed-in users get it, and only
 * while the profile is public (owners always get their own). The `v` parameter changes with the
 * photo, so browsers can keep it for a while.
 */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/people/[userId]/avatar">) {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return new Response(null, { status: 401 });

    const { userId } = await ctx.params;
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { image: true, banned: true, profile: { select: { isPublic: true } } },
    });
    const visible = user && !user.banned && (userId === session.user.id || isProfilePublic(user.profile));
    const photo = visible && user.image ? PHOTO.exec(user.image) : null;
    if (!photo) return new Response(null, { status: 404 });

    return new Response(Buffer.from(photo[2], "base64"), {
        headers: {
            "Content-Type": photo[1],
            "Cache-Control": "private, max-age=3600",
            "X-Content-Type-Options": "nosniff",
        },
    });
}
