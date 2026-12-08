import { TRPCError } from "@trpc/server";
import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import z from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import { GMAIL_SEND_SCOPE, SHEETS_SCOPE } from "@/features/executions/components/google-sheets/scope";
import { emailFromIdToken } from "@/features/google/id-token";
import { createTRPCRouter, fieldError, protectedProcedure } from "@/trpc/init";
import {
    AVATAR_DATA_URL,
    MAX_AVATAR_LENGTH,
    MAX_NAME_LENGTH,
    MAX_PASSWORD_LENGTH,
    MIN_PASSWORD_LENGTH,
} from "../limits";

const passwordProblem = (password: string) =>
    password.length < MIN_PASSWORD_LENGTH ? `Use at least ${MIN_PASSWORD_LENGTH} characters.`
        : password.length > MAX_PASSWORD_LENGTH ? `Use at most ${MAX_PASSWORD_LENGTH} characters.`
            : null;

/**
 * The signed in user's own account. Every procedure reads or changes only that user's rows,
 * and nothing secret (password hashes, session or Google tokens) ever leaves the server.
 */
export const profileRouter = createTRPCRouter({
    get: protectedProcedure.query(async ({ ctx }) => {
        const userId = ctx.auth.user.id;
        const [user, accounts, sessions, workflows, credentials, executions] = await Promise.all([
            prisma.user.findUniqueOrThrow({
                where: { id: userId },
                select: { name: true, email: true, image: true, role: true, createdAt: true },
            }),
            prisma.account.findMany({
                where: { userId },
                orderBy: { createdAt: "asc" },
                select: { id: true, providerId: true, password: true, idToken: true, scope: true, refreshToken: true, createdAt: true },
            }),
            prisma.session.findMany({
                where: { userId, expiresAt: { gt: new Date() } },
                orderBy: { updatedAt: "desc" },
                select: { id: true, createdAt: true, updatedAt: true, ipAddress: true, userAgent: true },
            }),
            prisma.workFlow.count({ where: { userId } }),
            prisma.credential.count({ where: { userId } }),
            prisma.execution.count({ where: { userId } }),
        ]);

        const scopes = (scope: string | null) => scope?.split(/[ ,]+/) ?? [];
        const current = ctx.auth.session.id;
        return {
            user,
            hasPassword: accounts.some((account) => account.providerId === "credential" && !!account.password),
            google: accounts
                .filter((account) => account.providerId === "google")
                .map((account) => ({
                    id: account.id,
                    email: emailFromIdToken(account.idToken),
                    connectedAt: account.createdAt,
                    gmail: !!account.refreshToken && scopes(account.scope).includes(GMAIL_SEND_SCOPE),
                    sheets: !!account.refreshToken && scopes(account.scope).includes(SHEETS_SCOPE),
                })),
            // This device first, then the most recently active.
            sessions: sessions
                .map((session) => ({ ...session, current: session.id === current }))
                .sort((a, b) => Number(b.current) - Number(a.current)),
            counts: { workflows, credentials, executions },
        };
    }),

    updateName: protectedProcedure
        .input(z.object({ name: z.string().max(1000) }))
        .mutation(async ({ ctx, input }) => {
            const name = input.name.trim().replace(/\s+/g, " ");
            if (!name) throw fieldError("name", "Enter your name.");
            if (name.length > MAX_NAME_LENGTH) throw fieldError("name", `Keep it under ${MAX_NAME_LENGTH} characters.`);
            await prisma.user.update({ where: { id: ctx.auth.user.id }, data: { name } });
            return { name };
        }),

    /** A photo the browser already cropped and shrank, as a data URL; null removes it. */
    updateImage: protectedProcedure
        .input(z.object({
            image: z.string()
                .max(MAX_AVATAR_LENGTH, "That photo is too large. Try a smaller one.")
                .regex(AVATAR_DATA_URL, "Use a PNG, JPEG or WebP image.")
                .nullable(),
        }))
        .mutation(async ({ ctx, input }) => {
            await prisma.user.update({ where: { id: ctx.auth.user.id }, data: { image: input.image } });
            return { image: input.image };
        }),

    /** For accounts made with Google, which have no password yet. Changing one goes through better-auth's own route. */
    setPassword: protectedProcedure
        .input(z.object({ newPassword: z.string().max(1000) }))
        .mutation(async ({ input }) => {
            const problem = passwordProblem(input.newPassword);
            if (problem) throw fieldError("newPassword", problem);
            try {
                await auth.api.setPassword({ body: { newPassword: input.newPassword }, headers: await headers() });
            } catch (error) {
                if (error instanceof APIError && error.body?.code === "PASSWORD_ALREADY_SET") {
                    throw new TRPCError({ code: "CONFLICT", message: "You already have a password. Use Change password instead." });
                }
                throw error;
            }
            return { ok: true };
        }),

    /** Signs another of the user's devices out. Deleting the session ends it at once. */
    revokeSession: protectedProcedure
        .input(z.object({ id: z.string().min(1).max(200) }))
        .mutation(async ({ ctx, input }) => {
            if (input.id === ctx.auth.session.id) {
                throw new TRPCError({ code: "BAD_REQUEST", message: "To sign out of this device, use Sign out in the menu." });
            }
            const { count } = await prisma.session.deleteMany({ where: { id: input.id, userId: ctx.auth.user.id } });
            if (!count) throw new TRPCError({ code: "NOT_FOUND", message: "That device was already signed out." });
            return { ok: true };
        }),

    revokeOtherSessions: protectedProcedure.mutation(async ({ ctx }) => {
        const { count } = await prisma.session.deleteMany({
            where: { userId: ctx.auth.user.id, id: { not: ctx.auth.session.id } },
        });
        return { count };
    }),
});
