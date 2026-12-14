import { TRPCError } from "@trpc/server";
import z from "zod";
import prisma from "@/lib/db";
import { adminProcedure, baseProcedure, createTRPCRouter } from "@/trpc/init";
import { joinSchema } from "../schema";
import { appOrigin, assertGmailConnected, sendInviteEmail } from "./invites";
import { countWaiting, inviteFromWaitlist, joinWaitlist, listWaitlist } from "./waitlist";

export const waitlistRouter = createTRPCRouter({
    /** Open to anyone: it's how someone without an account asks for one. */
    join: baseProcedure.input(joinSchema).mutation(async ({ input }) => {
        await joinWaitlist(input);
        return { email: input.email };
    }),

    list: adminProcedure.query(async () => ({ entries: await listWaitlist(), origin: await appOrigin() })),

    waitingCount: adminProcedure.query(() => countWaiting()),

    invite: adminProcedure
        .input(z.object({ id: z.string().min(1), send: z.boolean() }))
        .mutation(({ ctx, input }) => inviteFromWaitlist(ctx.auth.user.id, input.id, input.send)),

    /** Emails a link the admin just made on the Accounts page. */
    sendInvite: adminProcedure
        .input(z.object({ token: z.string().min(1).max(200) }))
        .mutation(async ({ ctx, input }) => {
            await assertGmailConnected(ctx.auth.user.id);
            return sendInviteEmail(ctx.auth.user.id, input.token);
        }),

    remove: adminProcedure
        .input(z.object({ id: z.string().min(1) }))
        .mutation(async ({ input }) => {
            const { count } = await prisma.waitlistEntry.deleteMany({ where: { id: input.id } });
            if (!count) throw new TRPCError({ code: "NOT_FOUND", message: "They're no longer on the list." });
            return { removed: true };
        }),
});
