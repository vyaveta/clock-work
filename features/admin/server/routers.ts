import { TRPCError } from "@trpc/server";
import z from "zod";
import prisma from "@/lib/db";
import { UserRole } from "@/lib/generated/prisma/enums";
import { clearInvites, getAccountLimit, setAccountLimit } from "@/lib/account-policy";
import { adminProcedure, createTRPCRouter, fieldError } from "@/trpc/init";
import { MAX_ACCOUNT_LIMIT } from "../limits";
import { createAccountAsAdmin, createInvite } from "./accounts";

const notFound = () => new TRPCError({ code: "NOT_FOUND", message: "This account no longer exists." });

/**
 * The admin panel. An admin sees each account and how many workflows it has,
 * never the workflows themselves: those stay visible to their owner only.
 */
export const adminRouter = createTRPCRouter({
    overview: adminProcedure.query(async ({ ctx }) => {
        const [accountLimit, members, admins, banned, pending, workflows, users] = await Promise.all([
            getAccountLimit(),
            prisma.user.count({ where: { role: UserRole.USER } }),
            prisma.user.count({ where: { role: UserRole.ADMIN } }),
            prisma.user.count({ where: { banned: true } }),
            prisma.user.count({ where: { accounts: { none: {} } } }),
            prisma.workFlow.count(),
            prisma.user.findMany({
                orderBy: { createdAt: "desc" },
                take: 1000,
                select: {
                    id: true, name: true, email: true, image: true, role: true,
                    banned: true, bannedAt: true, banReason: true, createdAt: true,
                    _count: { select: { workflows: true } },
                    accounts: { select: { providerId: true } },
                },
            }),
        ]);
        return {
            accountLimit,
            stats: { members, admins, banned, pending, workflows },
            users: users.map(({ _count, accounts, ...user }) => ({
                ...user,
                workflows: _count.workflows,
                /** How the user signs in: "credential" (email and password), "google"… */
                signIn: [...new Set(accounts.map((account) => account.providerId))],
                /** Created by an admin, and the person hasn't set a password yet. */
                invitePending: accounts.length === 0,
                you: user.id === ctx.auth.user.id,
            })),
        };
    }),

    setAccountLimit: adminProcedure
        .input(z.object({ limit: z.number().int().min(0).max(MAX_ACCOUNT_LIMIT) }))
        .mutation(async ({ input }) => {
            await setAccountLimit(input.limit);
            return { accountLimit: input.limit };
        }),

    createAccount: adminProcedure
        .input(z.object({
            name: z.string().trim().min(1, "Enter their name.").max(100),
            email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
        }))
        .mutation(async ({ input }) => {
            const taken = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
            if (taken) throw fieldError("email", "An account with this email already exists.");
            const { user, invite } = await createAccountAsAdmin(input);
            return { user: { id: user.id, name: user.name, email: user.email }, ...invite };
        }),

    newInvite: adminProcedure
        .input(z.object({ userId: z.string().min(1) }))
        .mutation(async ({ input }) => {
            const user = await prisma.user.findUnique({
                where: { id: input.userId },
                select: { name: true, email: true, banned: true, _count: { select: { accounts: true } } },
            });
            if (!user) throw notFound();
            // An invite sets a password. An account that can already sign in must never get one,
            // or its password could be changed by whoever holds the link.
            if (user._count.accounts > 0) {
                throw new TRPCError({ code: "BAD_REQUEST", message: `${user.name} has already set up their account.` });
            }
            if (user.banned) throw new TRPCError({ code: "BAD_REQUEST", message: `Unban ${user.name} first.` });
            return { user: { id: input.userId, name: user.name, email: user.email }, ...await createInvite(input.userId) };
        }),

    ban: adminProcedure
        .input(z.object({ userId: z.string().min(1), reason: z.string().trim().max(300).optional() }))
        .mutation(async ({ input }) => {
            const user = await prisma.user.findUnique({ where: { id: input.userId }, select: { name: true, role: true } });
            if (!user) throw notFound();
            if (user.role === UserRole.ADMIN) throw new TRPCError({ code: "BAD_REQUEST", message: "Admins can't be banned." });
            await prisma.$transaction([
                prisma.user.update({
                    where: { id: input.userId },
                    data: { banned: true, bannedAt: new Date(), banReason: input.reason || null },
                }),
                // Signs them out everywhere at once; new sign-ins are refused while the ban lasts.
                prisma.session.deleteMany({ where: { userId: input.userId } }),
                // An unused invite link stops working too; after an unban the admin can make a new one.
                clearInvites(input.userId),
            ]);
            return { name: user.name };
        }),

    unban: adminProcedure
        .input(z.object({ userId: z.string().min(1) }))
        .mutation(async ({ input }) => {
            const user = await prisma.user.findUnique({
                where: { id: input.userId },
                select: { name: true, _count: { select: { accounts: true } } },
            });
            if (!user) throw notFound();
            await prisma.user.update({ where: { id: input.userId }, data: { banned: false, bannedAt: null, banReason: null } });
            // The ban cancelled any invite link, so an account without a password needs a new one.
            return { name: user.name, invitePending: user._count.accounts === 0 };
        }),
});
