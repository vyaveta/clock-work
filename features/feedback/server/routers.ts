import { TRPCError } from "@trpc/server";
import z from "zod";
import prisma from "@/lib/db";
import { FeedbackStatus } from "@/lib/generated/prisma/enums";
import { adminProcedure, createTRPCRouter, pageProcedure } from "@/trpc/init";

/** Everything but the pictures, which are loaded from /api/feedback/screenshots/<id>. */
const report = {
    id: true, kind: true, title: true, details: true, page: true, status: true, createdAt: true,
    screenshots: { select: { id: true }, orderBy: { id: "asc" } },
} as const;

/** Sending is a plain upload to /api/feedback; this reads reports and moves them along. */
export const feedbackRouter = createTRPCRouter({
    mine: pageProcedure("/feedback").query(({ ctx }) => prisma.feedback.findMany({
        where: { userId: ctx.auth.user.id },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: report,
    })),

    all: adminProcedure.query(() => prisma.feedback.findMany({
        orderBy: { createdAt: "desc" },
        take: 500,
        select: { ...report, user: { select: { name: true, email: true, image: true } } },
    })),

    openCount: adminProcedure.query(() => prisma.feedback.count({ where: { status: FeedbackStatus.OPEN } })),

    setStatus: adminProcedure
        .input(z.object({ id: z.string().min(1), status: z.enum(FeedbackStatus) }))
        .mutation(async ({ input }) => {
            const { count } = await prisma.feedback.updateMany({ where: { id: input.id }, data: { status: input.status } });
            if (!count) throw new TRPCError({ code: "NOT_FOUND", message: "This report no longer exists." });
            return { status: input.status };
        }),
});
