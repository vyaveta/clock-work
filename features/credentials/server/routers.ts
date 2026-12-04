
import { PAGINATION } from "@/config/constants";
import prisma from "@/lib/db";
import { encrypt } from "@/lib/encryption";
import { CredentialType } from "@/lib/generated/prisma/enums";
import { createTRPCRouter, premiumProcedure, protectedProcedure } from "@/trpc/init";
import z from "zod";

// The stored secret is write-only: it is never included in a response.
const publicFields = {
    id: true,
    name: true,
    type: true,
    createdAt: true,
    updatedAt: true,
} as const;

const nameSchema = z.string().trim().min(1, "name is required");

export const credentialsRouter = createTRPCRouter({
    create: premiumProcedure
        .input(z.object({
            name: nameSchema,
            type: z.enum(CredentialType),
            value: z.string().trim().min(1, "value is required"),
        }))
        .mutation(({ ctx, input }) => {
            const { name, type, value } = input;

            return prisma.credential.create({
                data: { name, type, value: encrypt(value), userId: ctx.auth.user.id },
                select: publicFields,
            });
        }),

    remove: protectedProcedure
        .input(z.object({ id: z.string() }))
        .mutation(({ ctx, input }) => {
            return prisma.credential.delete({
                where: { id: input.id, userId: ctx.auth.user.id },
                select: publicFields,
            });
        }),

    // Type is fixed after creation so nodes already using the credential stay valid.
    update: protectedProcedure
        .input(z.object({
            id: z.string(),
            name: nameSchema,
            // Omit to keep the stored secret.
            value: z.string().trim().optional(),
        }))
        .mutation(({ ctx, input }) => {
            const { id, name, value } = input;

            return prisma.credential.update({
                where: { id, userId: ctx.auth.user.id },
                data: { name, ...(value ? { value: encrypt(value) } : {}) },
                select: publicFields,
            });
        }),

    getOne: protectedProcedure
        .input(z.object({ id: z.string() }))
        .query(({ ctx, input }) => {
            return prisma.credential.findUniqueOrThrow({
                where: { id: input.id, userId: ctx.auth.user.id },
                select: publicFields,
            });
        }),

    getMany: protectedProcedure
        .input(z.object({
            page: z.number().int().min(1).optional().default(PAGINATION.DEFAULT_PAGE),
            pageSize: z
                .number()
                .int()
                .min(PAGINATION.MIN_PAGE_SIZE)
                .max(PAGINATION.MAX_PAGE_SIZE)
                .default(PAGINATION.DEFAULT_PAGE_SIZE),
            search: z.string().optional().default(""),
        }))
        .query(async ({ ctx, input }) => {
            const { page, pageSize, search } = input;
            const where = {
                userId: ctx.auth.user.id,
                name: { contains: search, mode: "insensitive" as const },
            };

            const [items, totalCount] = await Promise.all([
                prisma.credential.findMany({
                    where,
                    take: pageSize,
                    skip: (page - 1) * pageSize,
                    orderBy: { updatedAt: "desc" },
                    select: publicFields,
                }),
                prisma.credential.count({ where }),
            ]);

            const totalPages = Math.ceil(totalCount / pageSize);

            return { items, totalCount, totalPages, page, hasNextPage: page < totalPages, hasPrevPage: page > 1 };
        }),

    getByType: protectedProcedure
        .input(z.object({ type: z.enum(CredentialType) }))
        .query(({ ctx, input }) => {
            return prisma.credential.findMany({
                where: { type: input.type, userId: ctx.auth.user.id },
                orderBy: { updatedAt: "desc" },
                select: publicFields,
            });
        }),
});
