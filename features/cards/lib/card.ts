import { THEMES, type ThemeId } from "./themes";

/**
 * What a picture card is made of. A card is described by its words, a look and a shape; the picture is drawn from that
 * when somebody opens its link, so nothing has to be stored. Shared by the dialog, the run and the drawing. Written up
 * in documentation/IMAGE_CARD_NODE.md.
 */

export type CardLayout = "headline" | "quote" | "number" | "list" | "photo";
export type CardShape = "portrait" | "square" | "story" | "wide";
/** How a picture fills the card when it has another shape: cut to fit, or shown whole over a blurred copy of itself. */
export type PhotoFit = "fill" | "whole";

export type CardColors = { background: string; text: string; accent: string };

export type Card = {
    layout: CardLayout;
    shape: CardShape;
    theme: ThemeId;
    /** The main words: the headline, the quote, the number, or the list's title. */
    title: string;
    /** The words that go with them: a sentence, who said it, what the number means, or the list's items, one per line. */
    text: string;
    /** A small line above the main words. */
    label: string;
    /** A name, handle or website at the bottom. */
    footer: string;
    /** The link of a picture behind the words, or an empty string. */
    photo: string;
    photoFit: PhotoFit;
    /** The person's own colours in place of the look's. */
    colors: CardColors | null;
};

export const SHAPES: Record<CardShape, { width: number; height: number; label: string; ratio: string; use: string }> = {
    portrait: { width: 1080, height: 1350, label: "Portrait", ratio: "4:5", use: "Instagram and Facebook feed" },
    square: { width: 1080, height: 1080, label: "Square", ratio: "1:1", use: "Works everywhere" },
    story: { width: 1080, height: 1920, label: "Story", ratio: "9:16", use: "Stories and status, too tall for an Instagram post" },
    wide: { width: 1200, height: 630, label: "Wide", ratio: "1.91:1", use: "LinkedIn, X and link previews" },
};

export const LAYOUTS: CardLayout[] = ["headline", "quote", "number", "list", "photo"];
export const LAYOUT_LABELS: Record<CardLayout, string> = { headline: "Headline", quote: "Quote", number: "Big number", list: "List", photo: "Photo" };
export const CARD_SHAPES = Object.keys(SHAPES) as CardShape[];

export type CardField = "label" | "title" | "text" | "footer";

export type FieldInfo = {
    label: string;
    /** What it is called in a message: "The headline is empty." */
    name: string;
    placeholder: string;
    max: number;
    /** The card makes no sense without it. */
    required?: boolean;
    /** Long text, typed in a larger box. */
    long?: boolean;
    /** Cut to fit, with an ellipsis, in place of failing: only for words that support the main ones. */
    shorten?: boolean;
};

const FOOTER: FieldInfo = { label: "At the bottom", name: "line at the bottom", placeholder: "@yourname", max: 60, shorten: true };
const LABEL: FieldInfo = { label: "Small line above", name: "small line above", placeholder: "NEW ON THE BLOG", max: 60, shorten: true };

/** The words each layout has room for, in the order the dialog asks for them. */
export const FIELDS: Record<CardLayout, Partial<Record<CardField, FieldInfo>>> = {
    headline: {
        title: { label: "Headline", name: "headline", placeholder: "Five habits that quietly save you an hour a day", max: 220, required: true, long: true },
        text: { label: "A sentence under it", name: "sentence under the headline", placeholder: "Small changes, made once, that pay you back every week.", max: 320, long: true, shorten: true },
        label: LABEL,
        footer: FOOTER,
    },
    quote: {
        title: { label: "Quote", name: "quote", placeholder: "The best time to plant a tree was twenty years ago. The second best time is now.", max: 500, required: true, long: true },
        text: { label: "Who said it", name: "name under the quote", placeholder: "Proverb", max: 80, shorten: true },
        footer: FOOTER,
    },
    number: {
        title: { label: "Number", name: "number", placeholder: "87%", max: 16, required: true },
        text: { label: "What it means", name: "text under the number", placeholder: "of our readers finish the newsletter they open", max: 200, long: true, shorten: true },
        label: LABEL,
        footer: FOOTER,
    },
    list: {
        title: { label: "Title", name: "title", placeholder: "Before you hit publish", max: 120, required: true },
        text: { label: "Items, one per line", name: "list", placeholder: "Read it out loud once\nCut the first paragraph\nCheck every link\nAsk one clear question", max: 1000, required: true, long: true },
        label: LABEL,
        footer: FOOTER,
    },
    photo: {
        title: { label: "Headline", name: "headline", placeholder: "Golden hour", max: 160 },
        footer: FOOTER,
    },
};

export const MAX_ITEMS = 10;
export const MAX_PHOTO_LINK = 1000;

const COLOR = /^#[0-9a-f]{6}$/i;
export const isColor = (value: unknown): value is string => typeof value === "string" && COLOR.test(value);

/* ---------------------------------- the words ---------------------------------- */

/**
 * AI text often comes as Markdown, and a card has no use for its marks: "**" and "#" would be drawn as they are. Links
 * keep their words. Line breaks are kept; runs of spaces and empty lines are not.
 */
export function plainWords(text: string) {
    return text
        // Letters with their accents as one character each, the way fonts have them.
        .normalize("NFC")
        .replace(/\r\n?/g, "\n")
        // "Bold" and "script" letters made of mathematical signs, which people paste into posts: the fonts have the plain ones.
        .replace(/[\u{1d400}-\u{1d7ff}]/gu, (letter) => letter.normalize("NFKC"))
        // Characters that are not meant to be seen (but not the one that joins emoji into one), and those that only mean
        // something in one font: a bullet copied from Word is one.
        .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u00ad\u200b\u200e\u200f\u2028\u2029\u2060\ufeff]|\p{Co}/gu, (found) => (found === "\t" || found === "\u2028" || found === "\u2029" ? " " : ""))
        .replace(/!?\[([^\]\n]*)\]\((?:[^()\s]|\([^()\s]*\))+\)/g, "$1")
        .replace(/^[ \t]*(?:#{1,6}[ \t]+|>[ \t]?|```.*$)/gm, "")
        .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, "$2")
        .replace(/(^|[\s(“"'])([*_`])(?=\S)([^*_`\n]*\S)\2(?=$|[\s).,!?;:”"'])/gm, "$1$3")
        .split("\n").map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim()).filter(Boolean).join("\n");
}

/** The items of a list, without the bullets or numbers in front of them: the card draws its own. */
export const listItems = (text: string) => text.split("\n").map((line) => line.replace(/^\s*(?:[-*•–—▪◦‣]|\(?\d{1,2}[.)])\s+/, "").trim()).filter(Boolean);

/** The card draws a quote mark, so the ones around the words are taken off. Marks inside them stay. */
export function withoutQuoteMarks(text: string) {
    const pair = /^(["“„«'‘])([\s\S]+)(["”“»'’])$/.exec(text.trim());
    return pair && !/["“”„«»]/.test(pair[2]) ? pair[2].trim() : text.trim();
}

/** Cut at a word, so that with its ellipsis it is no longer than `max` characters. */
export function shortened(text: string, max: number) {
    const letters = [...text];
    if (letters.length <= max) return text;
    const cut = letters.slice(0, max - 1).join("");
    const space = cut.search(/\s\S*$/);
    // A text without spaces (or with one far too early) is cut where the room ends.
    return `${(space > max * 0.5 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, "")}…`;
}

export const letterCount = (text: string) => [...text].length;

/**
 * The drawing places letters one after the other. It can't join or reorder them, put one mark on top of another, or go
 * from right to left. These are the kinds of writing that need none of that and were seen to come out right; a card in
 * any other is refused, not drawn badly.
 */
const NOT_DRAWN = /(?![\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}\p{Script=Georgian}\p{Script=Armenian}\p{Script=Ethiopic}\p{Script=Common}\p{Script=Inherited}])[\p{L}\p{M}\p{N}]/u;
/** What to call the ones most people write in. */
const WRITING: [name: string, pattern: RegExp][] = [
    ["Arabic", /\p{Script=Arabic}/u], ["Hebrew", /\p{Script=Hebrew}/u], ["Devanagari (Hindi, Marathi, Nepali)", /\p{Script=Devanagari}/u], ["Bengali", /\p{Script=Bengali}/u],
    ["Gurmukhi (Punjabi)", /\p{Script=Gurmukhi}/u], ["Gujarati", /\p{Script=Gujarati}/u], ["Odia", /\p{Script=Oriya}/u], ["Tamil", /\p{Script=Tamil}/u], ["Telugu", /\p{Script=Telugu}/u],
    ["Kannada", /\p{Script=Kannada}/u], ["Malayalam", /\p{Script=Malayalam}/u], ["Sinhala", /\p{Script=Sinhala}/u], ["Khmer", /\p{Script=Khmer}/u], ["Burmese", /\p{Script=Myanmar}/u],
    ["Thai", /\p{Script=Thai}/u], ["Lao", /\p{Script=Lao}/u], ["Tibetan", /\p{Script=Tibetan}/u], ["Mongolian", /\p{Script=Mongolian}/u], ["Dhivehi", /\p{Script=Thaana}/u],
];

/** The first kind of writing in a text that can't be drawn, by name, or null. */
export function unsupportedScript(text: string) {
    const letter = NOT_DRAWN.exec(text)?.[0];
    return letter === undefined ? null : WRITING.find(([, pattern]) => pattern.test(letter))?.[0] ?? "another alphabet";
}

/** Accents that have no letter of their own, such as the stress marks some dictionaries use: they can't be put over a letter. */
const LOOSE_ACCENTS = /[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u3099\u309a\ufe20-\ufe2f]+/g;

export type PreparedCard = {
    card: Card;
    /** What was cut or left out, in words meant for the person. */
    shortened: string[];
};

export class CardError extends Error {
    constructor(message: string, readonly field?: CardField | "photo") {
        super(message);
        this.name = "CardError";
    }
}

/**
 * Makes a card's words ready to draw: Markdown and doubled marks taken off, supporting text cut to fit. Throws a
 * CardError when the card can't be made, saying what to change. `photoLater`: its picture is not known yet, which is
 * fine for a preview.
 */
export function prepareCard(input: Card, { photoLater = false } = {}): PreparedCard {
    const fields = FIELDS[input.layout];
    const card: Card = { ...input, title: "", text: "", label: "", footer: "", photo: input.photo.trim() };
    const cut: string[] = [];
    for (const [key, info] of Object.entries(fields) as [CardField, FieldInfo][]) {
        const breaks = key === "text" ? input.layout === "list" : key === "title" && input.layout !== "number";
        let words = plainWords(input[key]);
        // Only a list, a headline and a quote keep their own line breaks.
        if (!breaks) words = words.replace(/\n/g, " ");
        if (key === "title" && input.layout === "quote") words = withoutQuoteMarks(words);
        if (key === "text" && input.layout === "quote") words = words.replace(/^[-–—~\s]+/, "");
        if (key === "text" && input.layout === "list") {
            const items = listItems(words);
            words = items.slice(0, MAX_ITEMS).join("\n");
            if (items.length > MAX_ITEMS) cut.push(`Only the first ${MAX_ITEMS} of ${items.length} items are on the card.`);
        }
        if (info.required && !words) throw new CardError(`The ${info.name} is empty.`, key);
        const script = unsupportedScript(words);
        if (script) throw new CardError(`The ${info.name} is in ${script}, which cards can't draw correctly yet.`, key);
        const plain = words.replace(LOOSE_ACCENTS, "");
        if (plain !== words) cut.push(`Some accents in the ${info.name} can't be drawn and were left out.`);
        words = plain;
        const length = letterCount(words);
        if (length > info.max) {
            if (!info.shorten) throw new CardError(`The ${info.name} is ${length.toLocaleString("en-US")} characters long. A card has room for ${info.max.toLocaleString("en-US")}.`, key);
            words = shortened(words, info.max);
            cut.push(`The ${info.name} was cut to ${info.max} characters.`);
        }
        card[key] = words;
    }
    if (input.layout === "photo" && !card.photo && !photoLater) throw new CardError("Add the link of a picture.", "photo");
    if (card.photo.length > MAX_PHOTO_LINK) throw new CardError(`The picture's link is too long: up to ${MAX_PHOTO_LINK.toLocaleString("en-US")} characters.`, "photo");
    return { card, shortened: cut };
}

/** What the picture says, for people who can't see it. */
export function cardAlt(card: Pick<Card, "layout" | "title" | "text" | "label">) {
    const title = card.title.replace(/\n/g, " ");
    if (card.layout === "quote") return `“${title}”${card.text ? ` ${card.text}` : ""}`;
    if (card.layout === "list") return `${title}: ${card.text.split("\n").join("; ")}`;
    // A number and what it means are one sentence.
    if (card.layout === "number") return [card.label, [title, card.text].filter(Boolean).join(" ")].filter(Boolean).join(": ");
    return [card.label, title, card.text].filter(Boolean).join(". ").replace(/([.!?…])\. /g, "$1 ");
}

export const DEFAULT_CARD: Card = {
    layout: "headline",
    shape: "portrait",
    theme: THEMES[0].id,
    title: "",
    text: "",
    label: "",
    footer: "",
    photo: "",
    photoFit: "fill",
    colors: null,
};
