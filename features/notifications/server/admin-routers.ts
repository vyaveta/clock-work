import { TRPCError } from "@trpc/server";
import z from "zod";
import { adminProcedure, createTRPCRouter, fieldError } from "@/trpc/init";
import { ANNOUNCEMENT_BODY_MAX, ANNOUNCEMENT_TITLE_MAX } from "../lib/constants";
import { cleanLink } from "../lib/link";
import { announcementAudience, deleteAnnouncement, listAnnouncements, publishAnnouncement } from "./announcements";

/** "What's new", for admins. Everything here is behind `adminProcedure`, whose role check reads the database on every call. */
export const announcementsRouter = createTRPCRouter({
    list: adminProcedure.query(() => listAnnouncements()),

    /** How many people and devices an announcement would reach, shown before it is sent. */
    audience: adminProcedure.query(() => announcementAudience()),

    send: adminProcedure
        // The exact limits are checked below, so a form can show each problem under its own field.
        .input(z.object({
            title: z.string().max(1000),
            body: z.string().max(5000),
            link: z.string().max(1000).default(""),
            push: z.boolean().default(false),
        }))
        .mutation(async ({ ctx, input }) => {
            const title = input.title.trim();
            const body = input.body.trim();
            if (!title) throw fieldError("title", "Write a title.");
            if (title.length > ANNOUNCEMENT_TITLE_MAX) throw fieldError("title", `Keep the title to ${ANNOUNCEMENT_TITLE_MAX} characters.`);
            if (!body) throw fieldError("body", "Write the message.");
            if (body.length > ANNOUNCEMENT_BODY_MAX) throw fieldError("body", `Keep the message to ${ANNOUNCEMENT_BODY_MAX} characters.`);
            const link = cleanLink(input.link);
            if ("error" in link) throw fieldError("link", link.error);

            return publishAnnouncement({ title, body, href: link.href, push: input.push, adminId: ctx.auth.user.id });
        }),

    remove: adminProcedure
        .input(z.object({ id: z.string().min(1).max(200) }))
        .mutation(async ({ input }) => {
            if (!await deleteAnnouncement(input.id)) {
                throw new TRPCError({ code: "NOT_FOUND", message: "This announcement was already deleted." });
            }
            return { id: input.id };
        }),
});
