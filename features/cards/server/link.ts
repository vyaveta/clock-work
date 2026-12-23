import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { appUrl } from "@/features/assets/server/public-link";
import { LAYOUTS, CARD_SHAPES, isColor, letterCount, type Card } from "../lib/card";

/**
 * A card's web address. It holds the card itself (its words, look and shape) and a signature, so the picture is drawn
 * again whenever somebody opens it and nothing is stored: a card never fills up a database and its address never stops
 * working. Without the right signature nothing is drawn, so nobody else can have this server make pictures. Written up
 * in documentation/IMAGE_CARD_NODE.md.
 */

/** With the rest of the address this stays under 2,048 characters, which every service takes. */
const MAX_CODE = 1_900;
/** Raised when the order below changes. Addresses made before then must go on working. */
const VERSION = 1;

/** Why a card can't have an address, in words meant for the person. */
export class CardLinkError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "CardLinkError";
    }
}

const signingKey = () => {
    const secret = process.env.CREDENTIAL_ENCRYPTION_KEY || process.env.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("CREDENTIAL_ENCRYPTION_KEY or BETTER_AUTH_SECRET must be set");
    // A label of its own, so a signature made for another kind of link is no good here.
    return createHash("sha256").update(`image-card-link:${secret}`).digest();
};

/** 128 bits: more than anyone can guess, in half the length of a full one. */
const sign = (code: string) => createHmac("sha256", signingKey()).update(code).digest().subarray(0, 16).toString("base64url");

function pack({ layout, shape, theme, title, text, label, footer, photo, photoFit, colors }: Card) {
    const parts = [VERSION, layout, shape, theme, title, text, label, footer, photo, photoFit === "whole" ? 1 : 0, colors ? [colors.background, colors.text, colors.accent] : 0];
    return deflateRawSync(JSON.stringify(parts), { level: 9 }).toString("base64url");
}

function unpack(code: string): Card | null {
    try {
        const parts: unknown = JSON.parse(inflateRawSync(Buffer.from(code, "base64url"), { maxOutputLength: 64 * 1024 }).toString("utf8"));
        if (!Array.isArray(parts) || parts[0] !== VERSION) return null;
        const [, layout, shape, theme, title, text, label, footer, photo, whole, colors] = parts;
        if (!LAYOUTS.includes(layout) || !CARD_SHAPES.includes(shape)) return null;
        if (![theme, title, text, label, footer, photo].every((part) => typeof part === "string")) return null;
        const own = Array.isArray(colors) && colors.length === 3 && colors.every(isColor) ? { background: colors[0], text: colors[1], accent: colors[2] } : null;
        return { layout, shape, theme, title, text, label, footer, photo, photoFit: whole ? "whole" : "fill", colors: own };
    } catch {
        return null;
    }
}

/** The end of the address, so a saved picture has a name that means something. */
const fileName = (title: string) =>
    `${title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 40).replace(/-+$/, "") || "card"}.jpg`;

export type CardLink = { code: string; name: string; url: string };

/** The address of a card that went through prepareCard. */
export function cardLink(card: Card): CardLink {
    const base = appUrl();
    if (!base) throw new CardLinkError("NEXT_PUBLIC_APP_URL is not set on the server, so a card can't get a web address. Set it to the address Clock Work runs at.");
    const code = pack(card);
    if (code.length > MAX_CODE) {
        const words = letterCount(card.title + card.text);
        throw new CardLinkError(card.photo.length > 400
            ? `The picture's own link is very long (${card.photo.length.toLocaleString("en-US")} characters), and together with the words it doesn't fit into the card's address. Use a shorter link or fewer words.`
            : `That is too much text for one card (${words.toLocaleString("en-US")} characters). Use fewer words.`);
    }
    const name = fileName(card.title);
    return { code, name, url: `${base}/api/cards/${code}/${sign(code)}/${name}` };
}

/** The card an address stands for, or null when it was not made here or has been changed. */
export function readCardLink(code: string, signature: string): Card | null {
    if (code.length > MAX_CODE) return null;
    const expected = Buffer.from(sign(code));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    return unpack(code);
}
