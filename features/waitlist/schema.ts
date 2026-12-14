import z from "zod"

/** What someone types to join the waiting list, checked in the form and again on the server. */
export const joinSchema = z.object({
    name: z.string().trim().min(1, "Enter your name.").max(100, "Keep it under 100 characters."),
    email: z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address.")),
    note: z.string().trim().max(500, "Keep it under 500 characters.").optional(),
    /** A field people never see: only a bot fills it in. */
    website: z.string().max(200).optional(),
})
