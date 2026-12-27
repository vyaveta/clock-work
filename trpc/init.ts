import { auth } from '@/lib/auth';
import { initTRPC, TRPCError } from '@trpc/server';
import { headers } from 'next/headers';
import { cache } from 'react';
import superjson from "superjson"
import "server-only";
import { isAdmin } from '@/lib/account-policy';
import { isClosedTo, PAGE_CLOSED } from '@/lib/page-access';

export const createTRPCContext = cache(async () => {
    const session = await auth.api.getSession({
        headers: await headers(),
    });

    return { session };
});

// Avoid exporting the entire t-object
// since it's not very descriptive.
// For instance, the use of a t variable
// is common in i18n libraries.
/** A problem with one input, so the form can show the message under that field. */
export class InputFieldError extends Error {
    constructor(readonly field: string, message: string) {
        super(message);
        this.name = "InputFieldError";
    }
}

/** A bad input for one form field; the client finds the field in `error.data.field`. */
export const fieldError = (field: string, message: string) =>
    new TRPCError({ code: "BAD_REQUEST", message, cause: new InputFieldError(field, message) });

const t = initTRPC.create({
    /**
     * @see https://trpc.io/docs/server/data-transformers
     */
    transformer: superjson,
    errorFormatter({ shape, error }) {
        return { ...shape, data: { ...shape.data, field: error.cause instanceof InputFieldError ? error.cause.field : undefined } };
    },
});

// Base router and procedure helpers
export const createTRPCRouter = t.router;
export const createCallerFactory = t.createCallerFactory;
export const baseProcedure = t.procedure;

export const protectedProcedure = baseProcedure.use(async ({ ctx, next }) => {

    const session = await auth.api.getSession({
        headers: await headers()
    })

    if (!session) {
        throw new TRPCError({
            code: "UNAUTHORIZED",
            message: "You must be signed in to do that.",
        });
    }

    return next({ ctx: { ...ctx, auth: session } });
});

/**
 * For what belongs to a page, so that hiding the page takes it away too. With several pages it is there while one of
 * them is. Which procedures use it is listed in documentation/HIDDEN_PAGES.md.
 */
export const pageProcedure = (...pages: string[]) =>
    protectedProcedure.use(async ({ ctx, next }) => {
        if (await isClosedTo(ctx.auth.user.id, ...pages)) {
            throw new TRPCError({ code: "FORBIDDEN", message: PAGE_CLOSED });
        }
        return next();
    });

/** Only for admins. The role is read from the database on every call, so a change applies at once. */
export const adminProcedure = protectedProcedure.use(async ({ ctx, next }) => {
    if (!await isAdmin(ctx.auth.user.id)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only an admin can do that." });
    }
    return next();
});
