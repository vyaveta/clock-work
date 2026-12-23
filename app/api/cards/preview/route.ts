import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { CARD_SHAPES, CardError, LAYOUTS, isColor, prepareCard } from "@/features/cards/lib/card";
import { THEME_IDS } from "@/features/cards/lib/themes";
import { drawCard } from "@/features/cards/server/draw";
import { CardFetchError } from "@/features/cards/server/fonts";
import { CardPhotoError } from "@/features/cards/server/photo";

export const maxDuration = 60;

const words = z.string().max(4_000);
const color = z.string().refine(isColor);
const schema = z.object({
    layout: z.enum(LAYOUTS),
    shape: z.enum(CARD_SHAPES),
    theme: z.enum(THEME_IDS),
    title: words,
    text: words,
    label: words,
    footer: words,
    photo: words,
    photoFit: z.enum(["fill", "whole"]),
    colors: z.object({ background: color, text: color, accent: color }).nullable(),
    /** Shows a made-up picture: the card will have one, but not before the workflow runs. */
    sample: z.boolean(),
});

const refuse = (message: string, status: number) => Response.json({ message }, { status });

/** Draws the card being set up in the Image card dialog. Nothing is saved, and it gets no address. */
export async function POST(request: Request) {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return refuse("Sign in to see the preview.", 401);
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return refuse("This card can't be drawn.", 400);
    const { sample, ...input } = parsed.data;
    try {
        const { card } = prepareCard(sample ? { ...input, photo: "" } : input, { photoLater: sample });
        const { jpeg } = await drawCard(card, { sample });
        return new Response(new Uint8Array(jpeg), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" } });
    } catch (error) {
        if (error instanceof CardError || error instanceof CardPhotoError) return refuse(error.message, 422);
        if (error instanceof CardFetchError) return refuse(error.message, 503);
        throw error;
    }
}
