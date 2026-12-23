import { CardError } from "@/features/cards/lib/card";
import { CardFetchError } from "@/features/cards/server/fonts";
import { CardPhotoError } from "@/features/cards/server/photo";
import { cardPicture } from "@/features/cards/server/picture";
import { readCardLink } from "@/features/cards/server/link";

export const maxDuration = 60;

type Context = { params: Promise<{ code: string; signature: string; name: string }> };

/**
 * A picture card, drawn from its own address (see features/cards/server/link.ts). This is what Instagram and other
 * services download. The same address always gives the same picture, so browsers and the network in between may keep it.
 */
export async function GET(request: Request, { params }: Context) {
    const { code, signature } = await params;
    const card = readCardLink(code, signature);
    if (!card) return new Response("There is no card at this address.", { status: 404 });

    const etag = `"${signature}"`;
    const keep = { "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable", ETag: etag };
    if (request.headers.get("if-none-match")?.includes(etag)) return new Response(null, { status: 304, headers: keep });

    const about = { "Content-Type": "image/jpeg", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff" };
    // Somebody only asks what is here: no need to draw it.
    if (request.method === "HEAD") return new Response(null, { headers: { ...about, ...keep } });
    try {
        const { jpeg, complete } = await cardPicture(code, card, { fromLink: true });
        // One that is missing something (its photo's site is down, say) must not be kept: the next one may be whole.
        return new Response(new Uint8Array(jpeg), { headers: { ...about, "Content-Length": String(jpeg.byteLength), ...(complete ? keep : { "Cache-Control": "no-store" }) } });
    } catch (error) {
        const later = error instanceof CardFetchError || (error instanceof CardPhotoError && error.transient);
        if (later || error instanceof CardPhotoError || error instanceof CardError) return new Response(error.message, { status: later ? 503 : 404, headers: { "Cache-Control": "no-store" } });
        throw error;
    }
}

export const HEAD = GET;
