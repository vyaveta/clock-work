import "server-only";
import { randomBytes } from "node:crypto";
import prisma from "@/lib/db";
import { auth } from "@/lib/auth";
import { asAdminCreation, clearInvites, INVITE_DAYS, INVITE_PREFIX, raiseAccountLimit } from "@/lib/account-policy";

export type Invite = { token: string; expiresAt: Date };

/**
 * A new invite link for an account that can't sign in yet; older links for it stop working.
 * The token goes through better-auth, so its password-reset endpoint accepts it.
 */
export async function createInvite(userId: string): Promise<Invite> {
    const context = await auth.$context;
    await clearInvites(userId);
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + INVITE_DAYS * 86_400_000);
    await context.internalAdapter.createVerificationValue({ identifier: `${INVITE_PREFIX}${token}`, value: userId, expiresAt });
    return { token, expiresAt };
}

/**
 * An account an admin creates for someone, even when the account limit is reached.
 * The limit then goes up by one, so the account never takes a sign-up slot.
 * It has no password: the person sets one from the invite link.
 */
export async function createAccountAsAdmin({ name, email }: { name: string; email: string }) {
    const context = await auth.$context;
    const user = await asAdminCreation(() => context.internalAdapter.createUser({ name, email, emailVerified: false }, { method: "admin" }));
    if (!user) throw new Error("The account could not be created.");
    await raiseAccountLimit();
    return { user, invite: await createInvite(user.id) };
}

/** Who an invite link is for, while it can still be used. */
export async function findInvite(token: string) {
    if (!token) return null;
    const context = await auth.$context;
    const verification = await context.internalAdapter.findVerificationValue(`${INVITE_PREFIX}${token}`);
    if (!verification || verification.expiresAt < new Date()) return null;
    const user = await prisma.user.findUnique({
        where: { id: verification.value },
        select: { name: true, email: true, banned: true, _count: { select: { accounts: true } } },
    });
    // An account that can already sign in has used its invite; a banned one can't use it.
    if (!user || user.banned || user._count.accounts > 0) return null;
    return { name: user.name, email: user.email, expiresAt: verification.expiresAt };
}
