import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { APIError } from "better-auth/api";
import prisma from "@/lib/db";
import { UserRole } from "@/lib/generated/prisma/enums";

/** How many accounts may sign up on their own until an admin changes it. */
export const DEFAULT_ACCOUNT_LIMIT = 5;
/** Error codes the sign-in and sign-up pages turn into messages. */
export const SIGNUPS_CLOSED = "SIGNUPS_CLOSED";
export const ACCOUNT_BANNED = "ACCOUNT_BANNED";
/**
 * An invite link carries a password-reset token for an account that has no way to sign in yet,
 * so the person picks their own password and the admin never knows it.
 */
export const INVITE_PREFIX = "reset-password:";
export const INVITE_DAYS = 7;

const SETTINGS_ID = 1;

export async function getAccountLimit() {
    const settings = await prisma.appSettings.findUnique({ where: { id: SETTINGS_ID }, select: { accountLimit: true } });
    return settings?.accountLimit ?? DEFAULT_ACCOUNT_LIMIT;
}

export const setAccountLimit = (accountLimit: number) => prisma.appSettings.upsert({
    where: { id: SETTINGS_ID },
    create: { id: SETTINGS_ID, accountLimit },
    update: { accountLimit },
});

/** One more slot, for an account an admin created, so it never takes a sign-up slot. */
export const raiseAccountLimit = () => prisma.appSettings.upsert({
    where: { id: SETTINGS_ID },
    create: { id: SETTINGS_ID, accountLimit: DEFAULT_ACCOUNT_LIMIT + 1 },
    update: { accountLimit: { increment: 1 } },
});

/** Accounts that count toward the limit: everyone but admins. Banned accounts still count. */
export const countLimitedAccounts = () => prisma.user.count({ where: { role: UserRole.USER } });

export async function getSignupStatus() {
    const [limit, used] = await Promise.all([getAccountLimit(), countLimitedAccounts()]);
    return { limit, used, open: used < limit };
}

const adminCreation = new AsyncLocalStorage<true>();

/** Runs `create` as an admin creating an account, which the account limit doesn't stop. */
export const asAdminCreation = <T>(create: () => Promise<T>) => adminCreation.run(true, create);

/**
 * Runs before every new user, whatever the sign-up method (email or Google).
 * Sign-ups stop at the limit, except the very first account and accounts an admin creates.
 */
export async function assertSignupAllowed() {
    if (adminCreation.getStore()) return;
    const [{ open }, anyone] = await Promise.all([getSignupStatus(), prisma.user.findFirst({ select: { id: true } })]);
    if (open || !anyone) return;
    throw new APIError("FORBIDDEN", {
        code: SIGNUPS_CLOSED,
        message: "Sign-ups are closed: Clock Work has reached its account limit. Ask the admin to create an account for you.",
    });
}

/** The first account on a new install runs the app. */
export async function promoteFirstAccount(userId: string) {
    if (await prisma.user.count() === 1) await prisma.user.update({ where: { id: userId }, data: { role: UserRole.ADMIN } });
}

export async function isBanned(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { banned: true } });
    return user?.banned ?? false;
}

/** Runs before every new session, so a banned user can't sign in by any method. */
export async function assertNotBanned(userId: string) {
    if (!await isBanned(userId)) return;
    throw new APIError("FORBIDDEN", {
        code: ACCOUNT_BANNED,
        message: "This account is banned. Contact the admin if you think this is a mistake.",
    });
}

export async function isAdmin(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    return user?.role === UserRole.ADMIN;
}

/** Deletes a user's invite links. Once the account can sign in, a leftover link must not reset its password. */
export const clearInvites = (userId: string) => prisma.verification.deleteMany({
    where: { value: userId, identifier: { startsWith: INVITE_PREFIX } },
});
