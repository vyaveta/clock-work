import { TRPCError } from "@trpc/server";
import z from "zod";
import prisma from "@/lib/db";
import { UserRole } from "@/lib/generated/prisma/enums";
import { clearInvites, getAccountLimit, setAccountLimit } from "@/lib/account-policy";
import {
    clearExecutionOverrides,
    countExecutionOverrides,
    countUsageByUser,
    getExecutionDefaults,
    setExecutionDefaults,
    setUserExecutionLimits,
} from "@/lib/execution-limits";
import { MAX_EXECUTION_LIMIT, NO_LIMIT, limitsFor } from "@/features/executions/limits";
import { FILE_NUMBER_RANGES, fileLimitsFor } from "@/features/documents/limits";
import { fileNumbersForAdmin, setFileNumbers, setOwnFileNumbers } from "@/features/documents/server/admin";
import { planState } from "@/features/billing/plan";
import { countPayments, describePolarError, listPayments, paymentTotals, syncEverything } from "@/lib/billing";
import { adminProcedure, createTRPCRouter, fieldError } from "@/trpc/init";
import { MAX_ACCOUNT_LIMIT } from "../limits";
import { createAccountAsAdmin, createInvite } from "./accounts";

const notFound = () => new TRPCError({ code: "NOT_FOUND", message: "This account no longer exists." });

/** A limit as saved: a number of runs, or -1 for no limit. */
const executionLimit = z.number().int().min(NO_LIMIT).max(MAX_EXECUTION_LIMIT);
/** The same for files someone keeps, and for the pages of one file. */
const fileNumber = ({ least, most }: { least: number; most: number }) => z.union([z.literal(NO_LIMIT), z.number().int().min(least).max(most)]);
const fileLimit = fileNumber(FILE_NUMBER_RANGES.files);
const pageLimit = fileNumber(FILE_NUMBER_RANGES.pages);

/**
 * The admin panel. An admin sees each account and how many workflows and files it has,
 * never what is in them: that stays visible to their owner only.
 */
export const adminRouter = createTRPCRouter({
    overview: adminProcedure.query(async ({ ctx }) => {
        const now = new Date();
        const [accountLimit, executionDefaults, customLimits, members, admins, banned, pending, workflows, pro, users] = await Promise.all([
            getAccountLimit(),
            getExecutionDefaults(),
            countExecutionOverrides(),
            prisma.user.count({ where: { role: UserRole.USER } }),
            prisma.user.count({ where: { role: UserRole.ADMIN } }),
            prisma.user.count({ where: { banned: true } }),
            prisma.user.count({ where: { accounts: { none: {} } } }),
            prisma.workFlow.count(),
            prisma.user.count({ where: { proUntil: { gt: now } } }),
            prisma.user.findMany({
                orderBy: { createdAt: "desc" },
                take: 1000,
                select: {
                    id: true, name: true, email: true, image: true, role: true,
                    banned: true, bannedAt: true, banReason: true, createdAt: true,
                    dailyExecutionLimit: true, monthlyExecutionLimit: true,
                    proUntil: true, proStatus: true, proRenews: true, proSubscriptionId: true, planSyncedAt: true,
                    _count: { select: { workflows: true } },
                    accounts: { select: { providerId: true } },
                },
            }),
        ]);
        const ids = users.map((user) => user.id);
        const [usage, files] = await Promise.all([countUsageByUser(ids), fileNumbersForAdmin(ids)]);
        return {
            accountLimit,
            /** The numbers an account follows unless it has its own (-1: no limit), and how many accounts have their own. */
            executionLimits: { defaults: executionDefaults, customAccounts: customLimits },
            /** The same for the files people give Pika to read: how many, and how many pages each. */
            fileLimits: { everyone: files.everyone, customAccounts: files.customAccounts },
            stats: { members, admins, banned, pending, workflows, pro },
            users: users.map(({ _count, accounts, proStatus, proRenews, proSubscriptionId, planSyncedAt, ...user }) => {
                const limits = limitsFor(user, executionDefaults, now);
                const used = usage.get(user.id);
                const { own, count } = files.of(user.id);
                return {
                    ...user,
                    workflows: _count.workflows,
                    /** Free, or on Pro until `until`; `state` also says if it renews, was cancelled or failed to pay. */
                    plan: { name: limits.plan, state: planState({ proUntil: user.proUntil, proStatus, proRenews, proSubscriptionId, planSyncedAt }, now), until: user.proUntil },
                    /** Runs started today and this month (UTC), against what the account may do. Admins have no limits. */
                    executions: { today: used?.day ?? 0, month: used?.month ?? 0, dailyLimit: limits.daily, monthlyLimit: limits.monthly },
                    /** Files for Pika: how many there are (null: could not be counted), how many there may be, and the account's own numbers. */
                    files: { count, limit: fileLimitsFor(user.role, own, files.everyone).files, own },
                    /** How the user signs in: "credential" (email and password), "google"… */
                    signIn: [...new Set(accounts.map((account) => account.providerId))],
                    /** Created by an admin, and the person hasn't set a password yet. */
                    invitePending: accounts.length === 0,
                    you: user.id === ctx.auth.user.id,
                };
            }),
        };
    }),

    setAccountLimit: adminProcedure
        .input(z.object({ limit: z.number().int().min(0).max(MAX_ACCOUNT_LIMIT) }))
        .mutation(async ({ input }) => {
            await setAccountLimit(input.limit);
            return { accountLimit: input.limit };
        }),

    /**
     * What everyone gets unless an admin set their own limit: runs per day and per month, -1 for no
     * limit. `proDaily` and `proMonthly` are what an account on the Pro plan gets instead; left out, they stay as
     * they are. `replaceCustom` also takes away the limits set for individual accounts, so the new
     * numbers really are for everyone.
     */
    setExecutionDefaults: adminProcedure
        .input(z.object({
            daily: executionLimit,
            monthly: executionLimit,
            proDaily: executionLimit.optional(),
            proMonthly: executionLimit.optional(),
            replaceCustom: z.boolean().default(false),
        }))
        .mutation(async ({ input }) => {
            const { replaceCustom, ...defaults } = input;
            await setExecutionDefaults(defaults);
            const cleared = replaceCustom ? await clearExecutionOverrides() : 0;
            return { ...defaults, cleared };
        }),

    /** Limits for one account. A value is a number (-1: no limit), or null to follow the default. */
    setUserExecutionLimits: adminProcedure
        .input(z.object({ userId: z.string().min(1), daily: executionLimit.nullable(), monthly: executionLimit.nullable() }))
        .mutation(async ({ input }) => {
            const user = await prisma.user.findUnique({ where: { id: input.userId }, select: { name: true, role: true } });
            if (!user) throw notFound();
            if (user.role === UserRole.ADMIN) throw new TRPCError({ code: "BAD_REQUEST", message: "Admins are never limited." });
            await setUserExecutionLimits(input.userId, { daily: input.daily, monthly: input.monthly });
            return { name: user.name };
        }),

    /** How many files everyone may keep for Pika, and how many pages each may have; -1 is no limit. */
    setFileLimits: adminProcedure
        .input(z.object({ files: fileLimit, pages: pageLimit, replaceCustom: z.boolean().default(false) }))
        .mutation(async ({ input: { replaceCustom, ...numbers } }) => ({ cleared: await setFileNumbers(numbers, replaceCustom) })),

    /** File limits for one account. A value is a number (-1: no limit), or null to follow everyone's. */
    setUserFileLimits: adminProcedure
        .input(z.object({ userId: z.string().min(1), files: fileLimit.nullable(), pages: pageLimit.nullable() }))
        .mutation(async ({ input: { userId, ...own } }) => {
            const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, role: true } });
            if (!user) throw notFound();
            if (user.role === UserRole.ADMIN) throw new TRPCError({ code: "BAD_REQUEST", message: "Admins are never limited." });
            await setOwnFileNumbers(userId, own);
            return { name: user.name };
        }),

    /** The top of the Payments tab: money collected per currency, accounts on Pro, and how many payments each filter shows. */
    paymentSummary: adminProcedure.query(async () => {
        const [totals, counts] = await Promise.all([paymentTotals(), countPayments()]);
        return { ...totals, counts };
    }),

    /** Every payment Clock Work has heard of from Polar, newest first, 25 to a page. */
    payments: adminProcedure
        .input(z.object({
            filter: z.enum(["all", "paid", "refunded", "other"]).default("all"),
            query: z.string().max(100).default(""),
            page: z.number().int().min(1).max(10_000).default(1),
        }))
        .query(async ({ input }) => {
            const { items, total, pageCount, page } = await listPayments(input);
            return { total, pageCount, page, items: items.map(({ user, ...payment }) => ({ ...payment, account: user })) };
        }),

    /**
     * Reads every order and every Pro subscription from Polar and keeps them, so the list matches Polar even if a
     * message from it was missed. Only reads: nothing is changed in Polar.
     */
    refreshPayments: adminProcedure.mutation(async () => {
        try {
            return await syncEverything();
        } catch (error) {
            console.error("Could not refresh payments from Polar:", error instanceof Error ? error.message : error);
            throw new TRPCError({ code: "BAD_GATEWAY", message: describePolarError(error) });
        }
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
