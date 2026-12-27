import { TRPCError } from "@trpc/server";
import z from "zod";
import prisma from "@/lib/db";
import { keySkillsForProfile } from "@/features/career/server/store";
import { AUTHOR_SELECT, author, avatarUrl, isProfilePublic } from "@/features/explore/server/public-data";
import { notifyFollow } from "@/features/notifications/server/service";
import { socialLinksOf } from "@/features/profile/lib/public-profile";
import { createTRPCRouter, pageProcedure } from "@/trpc/init";

/**
 * Other users' profiles. A private profile shows nothing but the fact that it's private; owners
 * always see their own. Email addresses are never shown.
 *
 * Following works from a profile: it counts on both profiles, tells the person once, and is only
 * possible for a profile the viewer can see. Someone whose own profile is private shows up in a
 * list of followers as "Private user", with no name, photo or link.
 */

const userInput = z.object({ userId: z.string().min(1).max(200) });

const unavailable = () => new TRPCError({ code: "NOT_FOUND", message: "This profile isn't available." });

// A banned account is gone as far as anyone can see, so it is not counted either: the numbers match the lists.
const countFollowers = (userId: string) => prisma.follow.count({ where: { followingId: userId, follower: { banned: false } } });
const countFollowing = (userId: string) => prisma.follow.count({ where: { followerId: userId, following: { banned: false } } });

export const peopleRouter = createTRPCRouter({
    get: pageProcedure("/explore")
        .input(userInput)
        .query(async ({ ctx, input }) => {
            const viewerId = ctx.auth.user.id;
            const user = await prisma.user.findUnique({
                where: { id: input.userId },
                select: { id: true, name: true, image: true, createdAt: true, updatedAt: true, banned: true, profile: true },
            });
            if (!user || user.banned) throw unavailable();

            const isSelf = user.id === viewerId;
            const isPublic = isProfilePublic(user.profile);
            if (!isPublic && !isSelf) return { visible: false as const };

            const [totals, followers, following, viewerFollows, skills] = await Promise.all([
                prisma.workFlow.aggregate({
                    where: { userId: user.id, isPublic: true },
                    _count: { _all: true },
                    _sum: { starCount: true, forkCount: true },
                }),
                countFollowers(user.id),
                countFollowing(user.id),
                isSelf
                    ? Promise.resolve(null)
                    : prisma.follow.findUnique({
                        where: { followerId_followingId: { followerId: viewerId, followingId: user.id } },
                        select: { followerId: true },
                    }),
                // Only after the profile is known to be visible: a private profile never reaches this read.
                keySkillsForProfile(user.id),
            ]);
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
                    /** The skills they starred in their career profile: the only part of it that is ever shown. */
                    skills,
                },
                stats: {
                    workflows: totals._count._all,
                    stars: totals._sum.starCount ?? 0,
                    forks: totals._sum.forkCount ?? 0,
                },
                follows: { followers, following, viewerFollows: viewerFollows !== null },
            };
        }),

    /**
     * Follows or unfollows someone. Following is only possible for a profile the viewer can see, never for
     * yourself, and tells the person once. Unfollowing always works, even once the profile went private.
     */
    setFollow: pageProcedure("/explore")
        .input(userInput.extend({ following: z.boolean() }))
        .mutation(async ({ ctx, input }) => {
            const viewerId = ctx.auth.user.id;
            if (input.userId === viewerId) throw new TRPCError({ code: "BAD_REQUEST", message: "You can't follow yourself." });

            if (input.following) {
                const target = await prisma.user.findUnique({
                    where: { id: input.userId },
                    select: { id: true, banned: true, profile: { select: { isPublic: true } } },
                });
                if (!target || target.banned || !isProfilePublic(target.profile)) throw unavailable();

                const made = await prisma.follow.createMany({
                    data: [{ followerId: viewerId, followingId: target.id }],
                    skipDuplicates: true,
                });
                // Only the call that made the follow tells them; following again changes nothing.
                if (made.count === 1) await notifyFollow({ recipientId: target.id, actorId: viewerId });
            } else {
                await prisma.follow.deleteMany({ where: { followerId: viewerId, followingId: input.userId } });
            }
            const followers = await countFollowers(input.userId);
            return { userId: input.userId, following: input.following, followers };
        }),

    /** Who follows a person, or who they follow, newest first. Others' private profiles are listed without a name. */
    follows: pageProcedure("/explore")
        .input(userInput.extend({
            direction: z.enum(["followers", "following"]),
            limit: z.number().int().min(1).max(100).default(20),
        }))
        .query(async ({ ctx, input }) => {
            const viewerId = ctx.auth.user.id;
            const owner = await prisma.user.findUnique({
                where: { id: input.userId },
                select: { id: true, banned: true, profile: { select: { isPublic: true } } },
            });
            if (!owner || owner.banned || (!isProfilePublic(owner.profile) && owner.id !== viewerId)) throw unavailable();

            const followers = input.direction === "followers";
            const rows = await prisma.follow.findMany({
                where: followers ? { followingId: owner.id } : { followerId: owner.id },
                orderBy: followers ? [{ createdAt: "desc" }, { followerId: "desc" }] : [{ createdAt: "desc" }, { followingId: "desc" }],
                take: input.limit + 1,
                select: {
                    createdAt: true,
                    follower: { select: { ...AUTHOR_SELECT, banned: true } },
                    following: { select: { ...AUTHOR_SELECT, banned: true } },
                },
            });
            const people = rows
                .slice(0, input.limit)
                .map((row) => ({ user: followers ? row.follower : row.following, since: row.createdAt }))
                // A banned account is gone as far as anyone can see.
                .filter(({ user }) => !user.banned)
                .map(({ user, since }) => ({ person: author(user, viewerId), since }));
            return { people, hasMore: rows.length > input.limit };
        }),
});
