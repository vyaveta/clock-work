import { generateSlug } from "random-word-slugs"

import { TRPCError } from "@trpc/server";
import prisma from "@/lib/db";
import { createTRPCRouter, fieldError, pageProcedure } from "@/trpc/init";
import { recountPopularity } from "@/features/explore/server/popularity";
import { MAX_DESCRIPTION_LENGTH, MAX_TAGS, normalizeDescription, normalizeTags } from "@/features/explore/lib/sharing";
import z from "zod";
import { PAGINATION } from "@/config/constants";
import { NodeType } from "@/lib/generated/prisma/enums";
import { Edge, Node, Position } from "@xyflow/react";
import { inngest } from "@/inngest/client";
import { queueNextSchedulerOccurrence } from "@/inngest/scheduling";
import { armRssTriggers } from "@/features/triggers/rss-trigger/arm";
import { armGmailTriggers } from "@/features/triggers/gmail-trigger/arm";
import { createId } from "@paralleldrive/cuid2";
import { summarizeNodes } from "./summary";
import { WORKFLOW_SORTS } from "../params";
import { checkExecutionAllowed } from "@/lib/execution-limits";
import { limitMessage } from "@/features/executions/limits";

export const workflowsRouter = createTRPCRouter({
    /** An empty workflow, with a made-up name unless it is given one. */
    create: pageProcedure("/workflows").input(z.object({ name: z.string().trim().min(1).max(80).optional() }).optional()).mutation(({ ctx, input }) => {
        return prisma.workFlow.create({
            data: {
                name: input?.name ?? generateSlug(3),
                userId: ctx.auth.user.id,
                nodes: {
                    create: {
                        type: NodeType.INITIAL,
                        position: { x: 0, y: 0 },
                        name: NodeType.INITIAL,
                    }
                }
            }
        })
    }),

    remove: pageProcedure("/workflows").
        input(z.object({ id: z.string() })).
        mutation(async ({ ctx, input }) => {
            const workflow = await prisma.workFlow.delete({
                where: {
                    userId: ctx.auth.user.id,
                    id: input.id
                }
            })
            // A deleted fork no longer counts toward the original's forks.
            await recountPopularity([workflow.forkedFromId])
            return workflow
        }),

    /**
     * Who can see the workflow, and how Explore describes it. The first time it's made public it
     * gets its public address, which stays the same if it's made private and public again.
     */
    updateSharing: pageProcedure("/workflows")
        .input(z.object({
            id: z.string(),
            isPublic: z.boolean(),
            description: z.string().max(5000),
            tags: z.array(z.string().max(200)).max(50),
        }))
        .mutation(async ({ ctx, input }) => {
            const userId = ctx.auth.user.id
            const description = normalizeDescription(input.description)
            if (description.length > MAX_DESCRIPTION_LENGTH) throw fieldError("description", `Keep it under ${MAX_DESCRIPTION_LENGTH} characters.`)
            const tags = normalizeTags(input.tags)
            if (tags.length > MAX_TAGS) throw fieldError("tags", `Use at most ${MAX_TAGS} tags.`)

            const workflow = await prisma.workFlow.findUniqueOrThrow({
                where: { id: input.id, userId },
                select: { publicId: true, publishedAt: true, nodes: { where: { type: { not: NodeType.INITIAL } }, select: { id: true }, take: 1 } },
            })
            if (input.isPublic && !workflow.nodes.length) {
                throw new TRPCError({ code: "BAD_REQUEST", message: "Add a step and save the workflow before you make it public." })
            }

            return prisma.workFlow.update({
                where: { id: input.id, userId },
                data: {
                    isPublic: input.isPublic,
                    description: description || null,
                    tags,
                    ...(input.isPublic && !workflow.publicId ? { publicId: createId() } : {}),
                    ...(input.isPublic && !workflow.publishedAt ? { publishedAt: new Date() } : {}),
                },
                select: { id: true, name: true, isPublic: true, publicId: true, description: true, tags: true },
            })
        }),

    updateName: pageProcedure("/workflows").input(z.object({ id: z.string(), name: z.string() })).
        mutation(({ ctx, input }) => {
            return prisma.workFlow.update({
                where: {
                    userId: ctx.auth.user.id,
                    id: input.id
                },
                data: {
                    name: input.name
                }
            })
        }),
    update: pageProcedure("/workflows").input(z.object({
        id: z.string(),
        nodes: z.array(
            z.object({
                id: z.string(),
                type: z.string().nullish(),
                position: z.object({ x: z.number(), y: z.number() }),
                data: z.record(z.string(), z.any()).optional(),
            })
        ),
        edges: z.array(
            z.object({
                source: z.string(),
                target: z.string(),
                sourceHandle: z.string().nullish(),
                targetHandle: z.string().nullish()
            })
        )
    })).
        mutation(async ({ ctx, input }) => {

            const { id, nodes, edges } = input

            const workflow = await prisma.workFlow.findUniqueOrThrow({
                where: { id, userId: ctx.auth.user.id }
            })
            // Only link credentials that belong to this user; node data can be stale or forged.
            const ownedCredentials = await prisma.credential.findMany({
                where: { userId: ctx.auth.user.id },
                select: { id: true }
            })
            const ownedCredentialIds = new Set(ownedCredentials.map((credential) => credential.id))

            // transaction to ensure consistency

            const savedWorkflow = await prisma.$transaction(async (tx) => {
                // delete all existing nodes and cascade deletes connections
                await tx.node.deleteMany({
                    where: {
                        workflowId: id
                    }
                })

                // create new nodes
                await tx.node.createMany({
                    data: nodes.map(node => ({
                        id: node.id,
                        workflowId: id,
                        name: node.type || "unknown",
                        type: node.type as NodeType,
                        position: node.position,
                        data: node.data || {},
                        credentialId: ownedCredentialIds.has(node.data?.credentialId) ? node.data?.credentialId : null,
                    }))
                })

                //create connections
                await tx.connection.createMany({
                    data: edges.map((edge) => ({
                        workflowId: id,
                        fromNodeId: edge.source,
                        toNodeId: edge.target,
                        fromOutput: edge.sourceHandle || "main",
                        toInput: edge.targetHandle || "main",
                    }))
                })

                //update workflows updateAt timestamp
                await tx.workFlow.update({
                    where: { id },
                    data: { updatedAt: new Date() }
                })
                return workflow
            })

            await Promise.all(nodes
                .filter((node) => node.type === NodeType.SCHEDULE_TRIGGER)
                .map((node) => queueNextSchedulerOccurrence({
                    workflowId: id,
                    nodeId: node.id,
                    schedule: node.data?.schedule,
                })))

            // Check sheet triggers now, so rows already in the sheet are recorded at save
            // time. Otherwise the first row added after a settings change would be
            // swallowed as "already there" by the first webhook check.
            if (nodes.some((node) => node.type === NodeType.GOOGLE_SHEETS_TRIGGER)) {
                await inngest.send({ name: "sheets/changed", data: { workflowId: id } })
                    .catch((error) => console.error("Could not start a sheet trigger check", error))
            }

            // RSS triggers read their feeds now, so articles already there are recorded at
            // save time and only later ones start runs. Errors are logged, never thrown.
            await armRssTriggers(nodes)
            // Gmail triggers start watching from now on: only mail that arrives after the save runs.
            await armGmailTriggers(nodes)

            return savedWorkflow
        }),

    getOne: pageProcedure("/workflows").
        input(z.object({ id: z.string() })).
        query(async ({ ctx, input }) => {
            const workflow = await prisma.workFlow.findUniqueOrThrow({
                where: {
                    userId: ctx.auth.user.id,
                    id: input.id
                },
                include: {
                    nodes: true,
                    connections: true
                }
            })

            //transform server nodes to react-flow compatalbe nodes
            const nodes: Node[] = workflow.nodes.map((node) => ({
                id: node.id,
                type: node.type,
                position: node.position as { x: number, y: number },
                data: (node.data as Record<string, unknown>) || {},
            }))

            // transform server connections to react-flow compatable edges
            const edges: Edge[] = workflow.connections.map((connection) => ({
                id: connection.id,
                source: connection.fromNodeId,
                target: connection.toNodeId,
                sourceHandle: connection.fromOutput,
                targetHandle: connection.toInput,
            }))

            return { ...workflow, nodes, edges }
        }),

    getMany: pageProcedure("/workflows")
        .input(
            z.object({
                page: z.number().int().min(1).optional().default(PAGINATION.DEFAULT_PAGE),
                pageSize: z.number().int().min(PAGINATION.MIN_PAGE_SIZE).max(PAGINATION.MAX_PAGE_SIZE).default(PAGINATION.DEFAULT_PAGE_SIZE),
                search: z.string().optional().default(""),
                sort: z.enum(WORKFLOW_SORTS).optional().default("updated"),
            })
        ).
        query(async ({ ctx, input }) => {
            const { page, pageSize, search, sort } = input
            const userId = ctx.auth.user.id
            const where = { userId, name: { contains: search, mode: "insensitive" as const } }
            const orderBy = sort === "name" ? { name: "asc" as const } : sort === "created" ? { createdAt: "desc" as const } : { updatedAt: "desc" as const }
            const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)

            const [rows, totalCount, allCount, weekRuns] = await Promise.all([
                prisma.workFlow.findMany({
                    where,
                    take: pageSize,
                    skip: (page - 1) * pageSize,
                    orderBy,
                    select: {
                        id: true, name: true, createdAt: true, updatedAt: true,
                        isPublic: true, publicId: true, description: true, tags: true, starCount: true, forkCount: true,
                        // Shown as "Forked from …" while the original is still public.
                        forkedFrom: { select: { name: true, publicId: true, isPublic: true, user: { select: { banned: true } } } },
                        nodes: { select: { type: true, position: true, data: true } },
                    },
                }),
                prisma.workFlow.count({ where }),
                prisma.workFlow.count({ where: { userId } }),
                prisma.execution.groupBy({ by: ["status"], where: { userId, source: "workflow", startedAt: { gte: weekAgo } }, _count: { _all: true } }),
            ])

            // Latest run and this week's runs, for the workflows on this page only.
            const ids = rows.map((row) => row.id)
            const latest = ids.length
                ? await prisma.execution.groupBy({ by: ["workflowId"], where: { workflowId: { in: ids } }, _max: { startedAt: true } })
                : []
            const [lastRuns, weekByWorkflow] = await Promise.all([
                latest.length
                    ? prisma.execution.findMany({
                        where: { OR: latest.map((item) => ({ workflowId: item.workflowId, startedAt: item._max.startedAt! })) },
                        select: { id: true, workflowId: true, status: true, startedAt: true, completedAt: true, error: true },
                    })
                    : [],
                ids.length
                    ? prisma.execution.groupBy({ by: ["workflowId", "status"], where: { workflowId: { in: ids }, startedAt: { gte: weekAgo } }, _count: { _all: true } })
                    : [],
            ])

            const items = rows.map(({ nodes, forkedFrom, ...workflow }) => {
                const week = weekByWorkflow.filter((item) => item.workflowId === workflow.id)
                const run = lastRuns.find((item) => item.workflowId === workflow.id)
                return {
                    ...workflow,
                    forkedFrom: forkedFrom?.publicId && forkedFrom.isPublic && !forkedFrom.user.banned
                        ? { name: forkedFrom.name, publicId: forkedFrom.publicId }
                        : null,
                    ...summarizeNodes(nodes),
                    lastRun: run ? { id: run.id, status: run.status, startedAt: run.startedAt, completedAt: run.completedAt, error: run.error } : null,
                    runsThisWeek: week.reduce((sum, item) => sum + item._count._all, 0),
                    failedThisWeek: week.filter((item) => item.status === "FAILED").reduce((sum, item) => sum + item._count._all, 0),
                }
            })

            const countOf = (status: string) => weekRuns.find((item) => item.status === status)?._count._all ?? 0
            const stats = {
                workflows: allCount,
                runs: weekRuns.reduce((sum, item) => sum + item._count._all, 0),
                succeeded: countOf("SUCCESS"),
                failed: countOf("FAILED"),
                running: countOf("RUNNING"),
            }

            const totalPages = Math.ceil(totalCount / pageSize)
            const hasNextPage = page < totalPages
            const hasPrevPage = page > 1

            return { items, totalCount, hasNextPage, hasPrevPage, totalPages, page, stats }
        }),

    /** Copies a workflow with all its nodes, settings and connections. */
    duplicate: pageProcedure("/workflows").
        input(z.object({ id: z.string() })).
        mutation(async ({ ctx, input }) => {
            const source = await prisma.workFlow.findUniqueOrThrow({
                where: { id: input.id, userId: ctx.auth.user.id },
                include: { nodes: true, connections: true },
            })
            // Fresh node ids, so trigger state (sheet rows already seen, schedules) starts clean.
            const ids = new Map(source.nodes.map((node) => [node.id, createId()]))
            return prisma.$transaction(async (tx) => {
                const copy = await tx.workFlow.create({
                    data: {
                        name: `${source.name} copy`,
                        userId: ctx.auth.user.id,
                        // The copy starts private; its description and tags are ready if it's shared.
                        description: source.description,
                        tags: source.tags,
                        nodes: {
                            create: source.nodes.map((node) => ({
                                id: ids.get(node.id)!,
                                name: node.name,
                                type: node.type,
                                position: node.position ?? { x: 0, y: 0 },
                                data: node.data ?? {},
                                credentialId: node.credentialId,
                            })),
                        },
                    },
                })
                await tx.connection.createMany({
                    data: source.connections.map((connection) => ({
                        workflowId: copy.id,
                        fromNodeId: ids.get(connection.fromNodeId)!,
                        toNodeId: ids.get(connection.toNodeId)!,
                        fromOutput: connection.fromOutput,
                        toInput: connection.toInput,
                    })),
                })
                return copy
            })
        }),


    execute: pageProcedure("/workflows").
        input(z.object({ id: z.string(), triggerNodeId: z.string() })).
        mutation(async ({ ctx, input }) => {
           const workflow = await prisma.workFlow.findUniqueOrThrow({
            where: {
                id: input.id,
                userId: ctx.auth.user.id,
            }
           })

           // Answers at once when a limit is used up. The run itself is checked again when it starts.
           const hit = await checkExecutionAllowed(ctx.auth.user.id)
           if (hit) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: limitMessage(hit, new Date()) })

           await inngest.send({
            name: "workflow/execute",
            data: {workflowId: input.id, triggerNodeId: input.triggerNodeId}
           })

           return workflow
        })
})
