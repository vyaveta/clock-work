import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "@/trpc/init";
import { describePolarError, getBillingStatus, syncAccount } from "@/lib/billing";

const gone = () => new TRPCError({ code: "NOT_FOUND", message: "This account no longer exists." });

/** The signed-in person's plan and payments. Taking a payment happens at Polar, never here. */
export const billingRouter = createTRPCRouter({
    /** Their plan, what Pro costs, what each plan allows and what they have paid so far. */
    status: protectedProcedure.query(async ({ ctx }) => {
        const status = await getBillingStatus(ctx.auth.user.id);
        if (!status) throw gone();
        return status;
    }),

    /** Asks Polar about this account now: when they come back from paying, or when the page looks out of date. */
    sync: protectedProcedure.mutation(async ({ ctx }) => {
        try {
            await syncAccount(ctx.auth.user.id);
        } catch (error) {
            throw new TRPCError({ code: "BAD_GATEWAY", message: describePolarError(error) });
        }
        const status = await getBillingStatus(ctx.auth.user.id);
        if (!status) throw gone();
        return status;
    }),
});
