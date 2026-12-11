import "server-only";
import z from "zod";
import prisma from "@/lib/db";
import { FeedbackKind } from "@/lib/generated/prisma/enums";
import { MAX_DETAILS, MAX_PAGE, MAX_REPORTS_PER_DAY, MAX_SCREENSHOT_BYTES, MAX_SCREENSHOTS, MAX_TITLE } from "../limits";

/** A problem to show the person sending the report, with the status the route should answer with. */
export class FeedbackError extends Error {
    constructor(message: string, readonly status = 400) {
        super(message);
    }
}

const report = z.object({
    kind: z.enum(FeedbackKind, "Choose bug or suggestion."),
    title: z.string("Add a title.").trim().min(1, "Add a title.").max(MAX_TITLE, `Keep the title to ${MAX_TITLE} characters.`),
    details: z.string("Add some details.").trim().min(1, "Add some details.").max(MAX_DETAILS, `Keep the details to ${MAX_DETAILS} characters.`),
    page: z.string().trim().max(MAX_PAGE, `Keep "where it happened" to ${MAX_PAGE} characters.`).optional(),
});

const startsWith = (bytes: Uint8Array, expected: number[], at = 0) => expected.every((byte, index) => bytes[at + index] === byte);

/** The picture's real type, read from its first bytes: the browser's word for it is not trusted. */
export function imageType(bytes: Uint8Array) {
    if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
    if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
    // "RIFF", four bytes of length, then "WEBP".
    if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
    return null;
}

/** A form upload turns each line break into two characters, which would count twice against the limit. */
const text = (value: FormDataEntryValue | null) => typeof value === "string" ? value.replace(/\r\n/g, "\n") : value;

/** Checks and saves one report with its screenshots. */
export async function createFeedback(userId: string, form: FormData) {
    const parsed = report.safeParse({
        kind: form.get("kind"),
        title: text(form.get("title")),
        details: text(form.get("details")),
        page: form.get("page") ?? undefined,
    });
    if (!parsed.success) throw new FeedbackError(parsed.error.issues[0].message);

    const files = form.getAll("screenshots").filter((entry): entry is File => entry instanceof File);
    if (files.length > MAX_SCREENSHOTS) throw new FeedbackError(`Attach up to ${MAX_SCREENSHOTS} screenshots.`);
    if (files.some((file) => file.size > MAX_SCREENSHOT_BYTES)) throw new FeedbackError("A screenshot is too large. Crop it and try again.");
    const screenshots = await Promise.all(files.map(async (file) => {
        const content = new Uint8Array(await file.arrayBuffer());
        const mimeType = imageType(content);
        if (!mimeType) throw new FeedbackError("Screenshots must be PNG, JPEG or WebP pictures.");
        return { mimeType, sizeBytes: content.byteLength, content };
    }));

    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    if (await prisma.feedback.count({ where: { userId, createdAt: { gt: dayAgo } } }) >= MAX_REPORTS_PER_DAY) {
        throw new FeedbackError(`You've sent ${MAX_REPORTS_PER_DAY} reports in the last 24 hours. Try again later.`, 429);
    }

    const { page, ...fields } = parsed.data;
    return prisma.feedback.create({
        data: { userId, ...fields, page: page || null, screenshots: { create: screenshots } },
        select: { id: true },
    });
}
