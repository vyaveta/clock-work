import { TRPCError } from "@trpc/server";
import z from "zod";
import prisma from "@/lib/db";
import { createTRPCRouter, protectedProcedure } from "@/trpc/init";
import { avatarUrl, isProfilePublic } from "@/features/explore/server/public-data";
import { socialLinksOf } from "@/features/profile/lib/public-profile";

/**
 * Other users' profiles. A private profile shows nothing but the fact that it's private; owners
 * always see their own. Email addresses are never shown.
 */
export const peopleRouter = createTRPCRouter({
    get: protectedProcedure
        .input(z.object({ userId: z.string().min(1).max(200) }))
        .query(async ({ ctx, input }) => {
            const user = await prisma.user.findUnique({
                where: { id: input.userId },
                select: { id: true, name: true, image: true, createdAt: true, updatedAt: true, banned: true, profile: true },
            });
            if (!user || user.banned) throw new TRPCError({ code: "NOT_FOUND", message: "This profile isn't available." });

            const isSelf = user.id === ctx.auth.user.id;
            const isPublic = isProfilePublic(user.profile);
            if (!isPublic && !isSelf) return { visible: false as const };

            const totals = await prisma.workFlow.aggregate({
                where: { userId: user.id, isPublic: true },
                _count: { _all: true },
                _sum: { starCount: true, forkCount: true },
            });
            return {
                visible: true as const,
                isSelf,
                isPublic,
                person: {
                    id: user.id,
                    name: user.name,
                    image: avatarUrl(user),
                    memberSince: user.createdAt,
                    bio: user.profile?.bio ?? null,
                    links: socialLinksOf(user.profile),
                },
                stats: {
                    workflows: totals._count._all,
                    stars: totals._sum.starCount ?? 0,
                    forks: totals._sum.forkCount ?? 0,
                },
            };
        }),
});
