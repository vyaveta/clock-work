import { createId } from "@paralleldrive/cuid2";
import { TRPCError } from "@trpc/server";
import z from "zod";
import prisma from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { createTRPCRouter, pageProcedure } from "@/trpc/init";
import { notifyStar } from "@/features/notifications/server/service";
import { summarizeNodes } from "@/features/workflows/server/summary";
import { normalizeTag } from "../lib/sharing";
import { EXPLORE_FILTERS, EXPLORE_PAGE_SIZE, EXPLORE_SORTS, type ExploreSort } from "../params";
import { recountPopularity } from "./popularity";
import { AUTHOR_SELECT, author, forkNodeData, isProfilePublic, publicGraph, publicNodeData, realSteps } from "./public-data";

/**
 * Explore: public workflows, for any signed-in user. Nothing here reveals a workflow's or a step's
 * real id to anyone but its owner, and a private profile's owner shows only as "Private user".
 */

/** Public workflows others may see. A banned account's workflows are hidden. */
const LISTED = { isPublic: true, user: { banned: false } } satisfies Prisma.WorkFlowWhereInput;

const NEWEST = { publishedAt: { sort: "desc", nulls: "last" } } satisfies Prisma.WorkFlowOrderByWithRelationInput;
const ORDER: Record<ExploreSort, Prisma.WorkFlowOrderByWithRelationInput[]> = {
    popular: [{ popularity: "desc" }, { starCount: "desc" }, NEWEST, { id: "desc" }],
    stars: [{ starCount: "desc" }, { popularity: "desc" }, NEWEST, { id: "desc" }],
    forks: [{ forkCount: "desc" }, { popularity: "desc" }, NEWEST, { id: "desc" }],
    newest: [NEWEST, { id: "desc" }],
};

const publicIdInput = z.object({ publicId: z.string().min(1).max(64) });

const notFound = () => new TRPCError({ code: "NOT_FOUND", message: "This workflow isn't public anymore, or it was deleted." });

/** The summary from cleaned settings, so a trigger's description never shows what the page hides. */
const publicSummary = (nodes: { type: string; position: unknown; data: unknown }[]) =>
    summarizeNodes(nodes.map((node) => ({ ...node, data: publicNodeData(node.data) })));

export const exploreRouter = createTRPCRouter({
    list: pageProcedure("/explore")
        .input(z.object({
            page: z.number().int().min(1).default(1),
            pageSize: z.number().int().min(1).max(48).default(EXPLORE_PAGE_SIZE),
            search: z.string().max(200).default(""),
            tag: z.string().max(100).default(""),
            sort: z.enum(EXPLORE_SORTS).default("popular"),
            filter: z.enum(EXPLORE_FILTERS).default("all"),
            /** One person's public workflows. Empty unless their profile is public, or it's the viewer's own. */
            authorId: z.string().min(1).max(200).optional(),
        }))
        .query(async ({ ctx, input }) => {
            const viewerId = ctx.auth.user.id;
            const { page, pageSize, sort, filter, authorId } = input;
            const empty = { items: [], totalCount: 0, totalPages: 0, page, hasNextPage: false, hasPrevPage: page > 1 };
            if (authorId && authorId !== viewerId) {
                const profile = await prisma.profile.findUnique({ where: { userId: authorId }, select: { isPublic: true } });
                if (!isProfilePublic(profile)) return empty;
            }

            const search = input.search.trim();
            const searchTag = normalizeTag(search);
            const tag = normalizeTag(input.tag);
            const where: Prisma.WorkFlowWhereInput = {
                AND: [
                    LISTED,
                    { publicId: { not: null } },
                    tag ? { tags: { has: tag } } : {},
                    search ? {
                        OR: [
                            { name: { contains: search, mode: "insensitive" } },
                            { description: { contains: search, mode: "insensitive" } },
                            ...(searchTag ? [{ tags: { has: searchTag } }] : []),
                        ],
                    } : {},
                    filter === "starred" ? { stars: { some: { userId: viewerId } } } : {},
                    filter === "mine" ? { userId: viewerId } : {},
                    authorId ? { userId: authorId } : {},
                ],
            };

            const [rows, totalCount] = await Promise.all([
                prisma.workFlow.findMany({
                    where,
                    orderBy: ORDER[sort],
                    take: pageSize,
                    skip: (page - 1) * pageSize,
                    select: {
                        publicId: true,
                        name: true,
                        description: true,
                        tags: true,
                        starCount: true,
                        forkCount: true,
                        publishedAt: true,
                        updatedAt: true,
                        user: { select: AUTHOR_SELECT },
                        nodes: { select: { type: true, position: true, data: true } },
                        stars: { where: { userId: viewerId }, select: { userId: true } },
                    },
                }),
                prisma.workFlow.count({ where }),
            ]);

            const items = rows.map(({ user, nodes, stars, publicId, ...workflow }) => ({
                ...workflow,
                publicId: publicId ?? "",
                ...publicSummary(nodes),
                author: author(user, viewerId),
                isOwner: user.id === viewerId,
                starred: stars.length > 0,
            }));
            const totalPages = Math.ceil(totalCount / pageSize);
            return { items, totalCount, totalPages, page, hasNextPage: page < totalPages, hasPrevPage: page > 1 };
        }),

    /** The tags most public workflows use, for quick filters. */
    tags: pageProcedure("/explore").query(() => prisma.$queryRaw<{ tag: string; count: number }[]>`
        SELECT t.tag, COUNT(*)::int AS count
        FROM "workflow" w
        JOIN "user" u ON u."id" = w."userId"
        CROSS JOIN LATERAL unnest(w."tags") AS t(tag)
        WHERE w."isPublic" AND NOT u."banned"
        GROUP BY t.tag
        ORDER BY count DESC, t.tag ASC
        LIMIT 16`),

    get: pageProcedure("/explore")
        .input(publicIdInput)
        .query(async ({ ctx, input }) => {
            const viewerId = ctx.auth.user.id;
            const workflow = await prisma.workFlow.findFirst({
                // Owners can open their own page while it's private, to check it before sharing again.
                where: { AND: [{ publicId: input.publicId }, { OR: [LISTED, { userId: viewerId }] }] },
                select: {
                    id: true,
                    name: true,
                    description: true,
                    tags: true,
                    isPublic: true,
                    publishedAt: true,
                    updatedAt: true,
                    starCount: true,
                    forkCount: true,
                    user: { select: AUTHOR_SELECT },
                    forkedFrom: { select: { publicId: true, name: true, isPublic: true, user: { select: { banned: true } } } },
                    nodes: { select: { id: true, type: true, position: true, data: true } },
                    connections: { select: { fromNodeId: true, toNodeId: true, fromOutput: true, toInput: true } },
                    stars: { where: { userId: viewerId }, select: { userId: true } },
                },
            });
            if (!workflow) throw notFound();

            const { id, user, forkedFrom, nodes, connections, stars, ...details } = workflow;
            const isOwner = user.id === viewerId;
            return {
                ...details,
                publicId: input.publicId,
                // Only the owner gets the real id, to open the editor.
                workflowId: isOwner ? id : null,
                isOwner,
                starred: stars.length > 0,
                author: author(user, viewerId),
                forkedFrom: forkedFrom?.publicId && forkedFrom.isPublic && !forkedFrom.user.banned
                    ? { publicId: forkedFrom.publicId, name: forkedFrom.name }
                    : null,
                ...publicSummary(nodes),
                graph: publicGraph(nodes, connections),
            };
        }),

    setStar: pageProcedure("/explore")
        .input(publicIdInput.extend({ starred: z.boolean() }))
        .mutation(async ({ ctx, input }) => {
            const viewerId = ctx.auth.user.id;
            const workflow = await prisma.workFlow.findFirst({
                where: { AND: [LISTED, { publicId: input.publicId }] },
                select: { id: true, userId: true, name: true },
            });
            if (!workflow) throw notFound();
            if (workflow.userId === viewerId) throw new TRPCError({ code: "BAD_REQUEST", message: "You can't star your own workflow." });

            if (input.starred) {
                const made = await prisma.star.createMany({ data: [{ userId: viewerId, workflowId: workflow.id }], skipDuplicates: true });
                // Only the call that made the star tells the owner; starring again, or unstarring and starring back, doesn't.
                if (made.count === 1) {
                    await notifyStar({
                        recipientId: workflow.userId,
                        actorId: viewerId,
                        workflowId: workflow.id,
                        workflowName: workflow.name,
                        publicId: input.publicId,
                    });
                }
            } else {
                await prisma.star.deleteMany({ where: { userId: viewerId, workflowId: workflow.id } });
            }
            await recountPopularity([workflow.id]);
            const counts = await prisma.workFlow.findUniqueOrThrow({ where: { id: workflow.id }, select: { starCount: true, forkCount: true } });
            return { publicId: input.publicId, starred: input.starred, ...counts };
        }),

    /**
     * Copies a public workflow into the viewer's own workflows, private, with the page's cleaned
     * settings. Its schedule, sheet and feed triggers stay off until the new owner saves it.
     */
    fork: pageProcedure("/explore")
        .input(publicIdInput)
        .mutation(async ({ ctx, input }) => {
            const viewerId = ctx.auth.user.id;
            const source = await prisma.workFlow.findFirst({
                where: { AND: [LISTED, { publicId: input.publicId }] },
                select: { id: true, userId: true, name: true, description: true, tags: true, nodes: true, connections: true },
            });
            if (!source) throw notFound();
            if (source.userId === viewerId) {
                throw new TRPCError({ code: "BAD_REQUEST", message: "This is your own workflow. To copy it, use Duplicate on the Workflows page." });
            }
            const steps = realSteps(source.nodes);
            if (!steps.length) throw new TRPCError({ code: "BAD_REQUEST", message: "This workflow has no steps to fork yet." });

            // Fresh step ids, so the copy's triggers start clean and it shares no run status with the original.
            const ids = new Map(steps.map((node) => [node.id, createId()]));
            const links = source.connections.flatMap((connection) => {
                const fromNodeId = ids.get(connection.fromNodeId);
                const toNodeId = ids.get(connection.toNodeId);
                return fromNodeId && toNodeId ? [{ fromNodeId, toNodeId, fromOutput: connection.fromOutput, toInput: connection.toInput }] : [];
            });

            const copy = await prisma.$transaction(async (tx) => {
                const copy = await tx.workFlow.create({
                    data: {
                        name: source.name,
                        userId: viewerId,
                        description: source.description,
                        tags: source.tags,
                        forkedFromId: source.id,
                        nodes: {
                            create: steps.map((node) => ({
                                id: ids.get(node.id) ?? createId(),
                                name: node.name,
                                type: node.type,
                                position: node.position ?? { x: 0, y: 0 },
                                data: forkNodeData(node.type, node.data) as Prisma.InputJsonObject,
                            })),
                        },
                    },
                    select: { id: true, name: true },
                });
                await tx.connection.createMany({ data: links.map((link) => ({ ...link, workflowId: copy.id })) });
                return copy;
            });
            await recountPopularity([source.id]);
            return copy;
        }),
});
