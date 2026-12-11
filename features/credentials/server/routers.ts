import { TRPCError } from "@trpc/server";
import z from "zod";
import { PAGINATION } from "@/config/constants";
import prisma from "@/lib/db";
import { decrypt, encrypt } from "@/lib/encryption";
import { CredentialType } from "@/lib/generated/prisma/enums";
import { checkMetaApp } from "@/features/meta/server/graph";
import { createTRPCRouter, fieldError, protectedProcedure, requireActiveSubscription } from "@/trpc/init";
import {
    CLOUDFLARE_ACCOUNT_ID_PATTERN, META_APP_ID_PATTERN, META_CONFIG_ID_PATTERN, maskKey, readDetails, type CredentialDetails,
} from "../credential-types";

// The stored secret is write-only: it is never included in a response. `details` holds
// only what is safe to show, like a masked key or a Meta app's public App ID.
const publicFields = {
    id: true,
    name: true,
    type: true,
    details: true,
    createdAt: true,
    updatedAt: true,
} as const;

const API_KEY_TYPES = ["OPENAI", "GEMINI", "ANTHROPIC", "GROQ", "OPENROUTER", "NVIDIA"] as const;

const nameSchema = z.string().trim().min(1, "Give it a name").max(80, "Use 80 characters or fewer");
const secretSchema = (missing: string) => z.string().trim().min(1, missing).regex(/^\S+$/, "Remove the spaces: paste just the key");
const appIdSchema = z.string().trim().regex(META_APP_ID_PATTERN, "An App ID is a long number, like 1234567890123456");
const configIdSchema = z.string().trim().regex(META_CONFIG_ID_PATTERN, "A configuration ID is a long number").or(z.literal(""));
const accountIdSchema = z.string().trim().regex(CLOUDFLARE_ACCOUNT_ID_PATTERN, "An account ID is 32 letters and numbers");

const createInput = z.discriminatedUnion("type", [
    z.object({ type: z.enum(API_KEY_TYPES), name: nameSchema, value: secretSchema("Paste the API key") }),
    z.object({ type: z.literal(CredentialType.CLOUDFLARE), name: nameSchema, accountId: accountIdSchema, value: secretSchema("Paste the API token") }),
    z.object({
        type: z.literal(CredentialType.META_APP),
        name: nameSchema,
        appId: appIdSchema,
        appSecret: secretSchema("Paste the App Secret"),
        configId: configIdSchema.optional(),
    }),
]);

/** JSON without empty keys. */
const compact = (details: CredentialDetails) =>
    Object.fromEntries(Object.entries(details).filter(([, value]) => value)) as CredentialDetails;

/** Checks a Meta app with Meta itself, so a mistyped ID or secret is caught here, not halfway through connecting. */
async function verifyMetaApp(appId: string, appSecret: string) {
    const check = await checkMetaApp(appId, appSecret);
    if (check.ok) return check.name ?? undefined;
    throw check.field ? fieldError(check.field, check.message) : new TRPCError({ code: "BAD_GATEWAY", message: check.message });
}

/**
 * Credentials saved before keys got a hint get one the first time they are listed.
 * updatedAt is kept: adding a hint is not an edit.
 */
async function addMissingHints<T extends { id: string; type: CredentialType; details: unknown }>(rows: T[]) {
    const missing = rows.filter((row) => row.type !== "META_APP" && !readDetails(row.details).hint);
    if (!missing.length) return rows;
    const secrets = await prisma.credential.findMany({
        where: { id: { in: missing.map((row) => row.id) } },
        select: { id: true, value: true, updatedAt: true },
    });
    const hints = new Map<string, string>();
    await Promise.all(secrets.map(async ({ id, value, updatedAt }) => {
        let hint: string;
        try {
            hint = maskKey(decrypt(value));
        } catch {
            return; // Stored under an older encryption secret: nothing to show.
        }
        hints.set(id, hint);
        const kept = readDetails(missing.find((row) => row.id === id)?.details);
        await prisma.credential.update({ where: { id }, data: { details: { ...kept, hint }, updatedAt } });
    }));
    return rows.map((row) => hints.has(row.id) ? { ...row, details: { ...readDetails(row.details), hint: hints.get(row.id) } } : row);
}

export const credentialsRouter = createTRPCRouter({
    create: protectedProcedure
        .input(createInput)
        .mutation(async ({ ctx, input }) => {
            const userId = ctx.auth.user.id;

            if (input.type === CredentialType.META_APP) {
                // Not behind the subscription: posting to Facebook and Instagram stays free.
                const appName = await verifyMetaApp(input.appId, input.appSecret);
                return prisma.credential.create({
                    data: {
                        name: input.name,
                        type: input.type,
                        value: encrypt(input.appSecret),
                        details: compact({ appId: input.appId, appName, configId: input.configId }),
                        userId,
                    },
                    select: publicFields,
                });
            }

            await requireActiveSubscription(userId);
            return prisma.credential.create({
                data: {
                    name: input.name,
                    type: input.type,
                    value: encrypt(input.value),
                    details: compact({ hint: maskKey(input.value), accountId: input.type === CredentialType.CLOUDFLARE ? input.accountId : undefined }),
                    userId,
                },
                select: publicFields,
            });
        }),

    remove: protectedProcedure
        .input(z.object({ id: z.string() }))
        .mutation(({ ctx, input }) => {
            // Steps that used it keep their settings but lose the link; Pages connected through a Meta app are removed.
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
            // API keys: omit (or leave empty) to keep the saved key.
            value: z.string().trim().optional(),
            // Meta apps. Leave appSecret empty to keep the saved secret.
            appId: appIdSchema.optional(),
            appSecret: z.string().trim().optional(),
            configId: configIdSchema.optional(),
            // Cloudflare.
            accountId: accountIdSchema.optional(),
        }))
        .mutation(async ({ ctx, input }) => {
            const userId = ctx.auth.user.id;
            const existing = await prisma.credential.findFirst({ where: { id: input.id, userId }, select: { type: true, details: true } });
            if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "This credential no longer exists." });

            const saved = readDetails(existing.details);
            let value: string | undefined;
            let details: CredentialDetails | undefined;
            let appChanged = false;

            if (existing.type === CredentialType.META_APP) {
                const appId = input.appId ?? saved.appId ?? "";
                appChanged = appId !== saved.appId;
                const appSecret = input.appSecret || undefined;
                if (appSecret && /\s/.test(appSecret)) throw fieldError("appSecret", "Remove the spaces: paste just the secret");
                if (appChanged && !appSecret) throw fieldError("appSecret", "Each app has its own secret: paste the App Secret of this app too.");
                let appName = saved.appName;
                if (appSecret) {
                    appName = await verifyMetaApp(appId, appSecret);
                    value = encrypt(appSecret);
                }
                details = compact({ appId, appName, configId: input.configId ?? saved.configId });
            } else {
                if (input.value) {
                    if (/\s/.test(input.value)) throw fieldError("value", "Remove the spaces: paste just the key");
                    value = encrypt(input.value);
                }
                const hint = input.value ? maskKey(input.value) : saved.hint;
                const accountId = existing.type === CredentialType.CLOUDFLARE ? input.accountId ?? saved.accountId : undefined;
                if (input.value || accountId !== saved.accountId) details = compact({ hint, accountId });
            }

            return prisma.$transaction(async (tx) => {
                const credential = await tx.credential.update({
                    where: { id: input.id, userId },
                    data: { name: input.name, ...(value ? { value } : {}), ...(details ? { details } : {}) },
                    select: publicFields,
                });
                // Page tokens belong to the app that issued them: another app cannot use them.
                const removed = appChanged ? await tx.metaPage.deleteMany({ where: { credentialId: input.id } }) : { count: 0 };
                return { ...credential, disconnectedPages: removed.count };
            });
        }),

    getOne: protectedProcedure
        .input(z.object({ id: z.string() }))
        .query(async ({ ctx, input }) => {
            const credential = await prisma.credential.findFirst({
                where: { id: input.id, userId: ctx.auth.user.id },
                select: {
                    ...publicFields,
                    node: { select: { workflow: { select: { id: true, name: true } } } },
                    metaPages: { select: { pageId: true, name: true, instagramUsername: true, connectedBy: true }, orderBy: { name: "asc" } },
                },
            });
            if (!credential) throw new TRPCError({ code: "NOT_FOUND", message: "This credential does not exist, or it is not yours." });

            const [{ node, metaPages, details, ...rest }] = await addMissingHints([credential]);
            const workflows = new Map<string, { id: string; name: string; steps: number }>();
            for (const { workflow } of node) {
                const entry = workflows.get(workflow.id) ?? { ...workflow, steps: 0 };
                entry.steps += 1;
                workflows.set(workflow.id, entry);
            }
            return {
                ...rest,
                details: readDetails(details),
                workflows: [...workflows.values()].sort((a, b) => a.name.localeCompare(b.name)),
                pages: metaPages,
            };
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
            const userId = ctx.auth.user.id;
            const where = {
                userId,
                name: { contains: search, mode: "insensitive" as const },
            };

            const [rows, totalCount, allCount] = await Promise.all([
                prisma.credential.findMany({
                    where,
                    take: pageSize,
                    skip: (page - 1) * pageSize,
                    orderBy: { updatedAt: "desc" },
                    select: {
                        ...publicFields,
                        node: { select: { workflowId: true } },
                        metaPages: { select: { instagramId: true } },
                    },
                }),
                prisma.credential.count({ where }),
                // Tells "no credentials yet" apart from "none match the search".
                search ? prisma.credential.count({ where: { userId } }) : null,
            ]);

            const items = (await addMissingHints(rows)).map(({ node, metaPages, details, ...credential }) => ({
                ...credential,
                details: readDetails(details),
                usage: { steps: node.length, workflows: new Set(node.map((step) => step.workflowId)).size },
                connected: { pages: metaPages.length, instagram: metaPages.filter((metaPage) => metaPage.instagramId).length },
            }));
            const totalPages = Math.ceil(totalCount / pageSize);

            return { items, totalCount, allCount: allCount ?? totalCount, totalPages, page, hasNextPage: page < totalPages, hasPrevPage: page > 1 };
        }),

    getByType: protectedProcedure
        .input(z.object({ type: z.enum(CredentialType) }))
        .query(async ({ ctx, input }) => {
            const rows = await prisma.credential.findMany({
                where: { type: input.type, userId: ctx.auth.user.id },
                orderBy: { updatedAt: "desc" },
                select: publicFields,
            });
            return (await addMissingHints(rows)).map((credential) => ({ ...credential, details: readDetails(credential.details) }));
        }),
});
