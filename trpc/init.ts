import { auth } from '@/lib/auth';
import { initTRPC, TRPCError } from '@trpc/server';
import { headers } from 'next/headers';
import { cache } from 'react';
import superjson from "superjson"
import "server-only";
import { polarClient } from '@/lib/polar';
import { isAdmin } from '@/lib/account-policy';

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

/** Only for admins. The role is read from the database on every call, so a change applies at once. */
export const adminProcedure = protectedProcedure.use(async ({ ctx, next }) => {
    if (!await isAdmin(ctx.auth.user.id)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only an admin can do that." });
    }
    return next();
});


/** Throws FORBIDDEN (the client then offers an upgrade) unless the user has an active subscription. */
export async function requireActiveSubscription(userId: string) {
    // Users who never reached Polar have no customer record yet; treat them as free.
    const customer = await polarClient.customers.getStateExternal(userId)
        .catch((error: unknown) => {
            if (error instanceof Error && /ResourceNotFound/i.test(`${error.name} ${error.constructor.name}`)) return null
            throw error
        })

    if(!customer?.active_subscriptions || customer.active_subscriptions.length == 0) {
        throw new TRPCError({
            code: "FORBIDDEN",
            message: "Active Subscription required."
        })
    }
    return customer
}

export const premiumProcedure = protectedProcedure.use(
    async ({ctx, next}) => {
        const customer = await requireActiveSubscription(ctx.auth.user.id)
        return next({ ctx: {...ctx, customer}})
    }
)