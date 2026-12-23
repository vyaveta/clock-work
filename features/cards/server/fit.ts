/**
 * Making words fit. A picture has no scroll bar: the text has to be as large as its room allows, whatever its length,
 * and break into lines of about the same width. For that the width of a text must be known before it is drawn, so the
 * letters' widths are read from the font itself.
 */

export type FontMetrics = {
    /** A character's width as a part of the font size, or null when the font does not have it. */
    widthOf: (codePoint: number) => number | null;
};

/** The letters' widths from a TrueType font. Only the four tables that are needed are read. */
export function readMetrics(data: ArrayBuffer): FontMetrics {
    const view = new DataView(data);
    const tables = new Map<string, number>();
    const count = view.getUint16(4);
    for (let index = 0; index < count; index++) {
        const at = 12 + index * 16;
        tables.set(String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3)), view.getUint32(at + 8));
    }
    const table = (name: string) => {
        const at = tables.get(name);
        if (at === undefined) throw new Error(`The font has no ${name} table.`);
        return at;
    };
    const unitsPerEm = view.getUint16(table("head") + 18);
    const measured = view.getUint16(table("hhea") + 34);
    const hmtx = table("hmtx");
    const advance = (glyph: number) => view.getUint16(hmtx + 4 * Math.min(glyph, measured - 1)) / unitsPerEm;

    // The character map comes in several formats; 12 holds every character, 4 those up to U+FFFF.
    const cmap = table("cmap");
    let four: number | undefined;
    let twelve: number | undefined;
    for (let index = 0; index < view.getUint16(cmap + 2); index++) {
        const at = cmap + view.getUint32(cmap + 4 + index * 8 + 4);
        const format = view.getUint16(at);
        if (format === 4) four ??= at;
        if (format === 12) twelve ??= at;
    }
    const glyphOf = (code: number): number => {
        if (twelve !== undefined) {
            let low = 0;
            let high = view.getUint32(twelve + 12) - 1;
            while (low <= high) {
                const middle = (low + high) >> 1;
                const group = twelve + 16 + middle * 12;
                if (code < view.getUint32(group)) high = middle - 1;
                else if (code > view.getUint32(group + 4)) low = middle + 1;
                else return view.getUint32(group + 8) + code - view.getUint32(group);
            }
            return 0;
        }
        if (four === undefined || code > 0xffff) return 0;
        const twice = view.getUint16(four + 6);
        for (let at = 0; at < twice; at += 2) {
            if (code > view.getUint16(four + 14 + at)) continue;
            const start = view.getUint16(four + 16 + twice + at);
            if (code < start) return 0;
            const delta = view.getUint16(four + 16 + 2 * twice + at);
            const rangeAt = four + 16 + 3 * twice + at;
            const range = view.getUint16(rangeAt);
            if (!range) return (code + delta) & 0xffff;
            const glyph = view.getUint16(rangeAt + range + 2 * (code - start));
            return glyph ? (glyph + delta) & 0xffff : 0;
        }
        return 0;
    };

    const known = new Map<number, number | null>();
    return {
        widthOf: (code) => {
            let width = known.get(code);
            if (width === undefined) {
                const glyph = glyphOf(code);
                width = glyph ? advance(glyph) : null;
                known.set(code, width);
            }
            return width;
        },
    };
}

const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\ufe0f|^[\d#*]\ufe0f?\u20e3|\p{Regional_Indicator}/u;
/** Chinese, Japanese and Korean: every letter is as wide as it is high. */
const FULL_WIDTH = /[\u1100-\u115f\u2e80-\u303f\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|[\u{20000}-\u{3fffd}]/u;
const NO_WIDTH = /^[\p{Mn}\p{Me}\u200d\ufe0e\ufe0f]$/u;
const HANGUL = /\p{Script=Hangul}/u;
/** Marks that may not begin a line, and those that may not end one. */
const STAYS_WITH_PREVIOUS = /^[、。，．・：；？！）］｝〉》」』】〕〗〙〛ー々…‥ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ]/u;
const STAYS_WITH_NEXT = /[（［｛〈《「『【〔〖〘〚]$/u;

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

/** A text in the pieces a person sees as one letter: an emoji of several parts is one. */
export const graphemesOf = (text: string) => [...graphemes.segment(text)].map(({ segment }) => segment);
/** Drawn as a picture and not with a font. */
export const isEmoji = (grapheme: string) => EMOJI.test(grapheme);

/** A text without the parts that are not wanted, and without the gaps they would leave. */
export const leaveOut = (text: string, unwanted: (grapheme: string) => boolean) =>
    graphemesOf(text).filter((part) => !unwanted(part)).join("").split("\n").map((line) => line.replace(/ {2,}/g, " ").trim()).filter(Boolean).join("\n");

/** The width of a text as a part of its size, with `tracking` added after every letter. */
export function measure(text: string, font: FontMetrics, tracking = 0) {
    let width = 0;
    for (const segment of graphemesOf(text)) {
        width += tracking;
        if (isEmoji(segment)) {
            width += 1;
            continue;
        }
        for (const character of segment) {
            // A letter the font does not have is drawn in another font: its width is a careful guess.
            width += font.widthOf(character.codePointAt(0)!) ?? (FULL_WIDTH.test(character) ? 1 : NO_WIDTH.test(character) ? 0 : 0.66);
        }
    }
    return width;
}

type Piece = { text: string; width: number; /** A space goes before it when it does not begin a line. */ space: boolean };

/**
 * Where a word may be broken over two lines without a hyphen being added: in Chinese and Japanese after any letter, in
 * Korean only where there is a space.
 */
function breakable(word: string) {
    if (!FULL_WIDTH.test(word) || HANGUL.test(word)) return word.split(/(?<=[\p{L}\p{N}][-–—/])(?=[\p{L}\p{N}]{2})/u);
    const parts: string[] = [];
    for (const segment of graphemesOf(word)) {
        const last = parts.at(-1);
        const joins = last !== undefined && (STAYS_WITH_PREVIOUS.test(segment) || STAYS_WITH_NEXT.test(last) || (!FULL_WIDTH.test(segment) && !FULL_WIDTH.test(last.at(-1)!)));
        if (joins) parts[parts.length - 1] = last + segment;
        else parts.push(segment);
    }
    return parts;
}

type Style = { font: FontMetrics; tracking?: number };

function toPieces(paragraph: string, { font, tracking = 0 }: Style): Piece[] {
    return paragraph.split(" ").filter(Boolean).flatMap((word) => breakable(word).map((text, index) => ({ text, width: measure(text, font, tracking), space: index === 0 })));
}

type Line = { text: string; width: number };

/** Fills lines one after the other, none wider than `room` (in font sizes). */
function fill(pieces: Piece[], room: number, spaceWidth: number): Line[] {
    const lines: Line[] = [];
    for (const piece of pieces) {
        const line = lines.at(-1);
        const gap = piece.space ? spaceWidth : 0;
        if (line && line.width + gap + piece.width <= room) {
            line.text += (piece.space ? " " : "") + piece.text;
            line.width += gap + piece.width;
        } else {
            lines.push({ text: piece.text, width: piece.width });
        }
    }
    return lines;
}

/** The same number of lines as filling them gives, but as even in width as they get: no word is left alone on the last one. */
function balanced(pieces: Piece[], room: number, spaceWidth: number): Line[] {
    const lines = fill(pieces, room, spaceWidth);
    if (lines.length < 2) return lines;
    let low = Math.max(...pieces.map((piece) => piece.width));
    let high = room;
    for (let step = 0; step < 12; step++) {
        const middle = (low + high) / 2;
        if (fill(pieces, middle, spaceWidth).length > lines.length) low = middle;
        else high = middle;
    }
    return fill(pieces, high, spaceWidth);
}

export type FitOptions = Style & {
    width: number;
    height: number;
    /** The largest and smallest size the words may have, in pixels. */
    max: number;
    min: number;
    /** Height of a line, as a part of the size. */
    leading: number;
    /** Extra space between paragraphs, as a part of the size. */
    gap?: number;
    maxLines?: number;
};

export type Fitted = {
    size: number;
    /** The lines of each paragraph (a line break in the text starts a new one). */
    paragraphs: Line[][];
    /** How much of the room it takes, in pixels. */
    height: number;
    width: number;
};

const heightOf = (paragraphs: Line[][], size: number, leading: number, gap: number) =>
    size * (paragraphs.reduce((sum, lines) => sum + lines.length, 0) * leading + (paragraphs.length - 1) * gap);

/** The largest size at which a text fits its room, and how it breaks into lines there. */
export function fitText(text: string, options: FitOptions): Fitted {
    const { font, tracking = 0, width, height, max, min, leading, gap = 0, maxLines = Infinity } = options;
    const spaceWidth = (font.widthOf(32) ?? 0.28) + tracking;
    let texts = text.split("\n").map((paragraph) => toPieces(paragraph, { font, tracking })).filter((pieces) => pieces.length);
    // One very long word (a web address) must not make everything tiny: below this it is broken where the line ends.
    const smallest = Math.max(min, max * 0.3);
    const widest = width / smallest;
    texts = texts.map((pieces) => pieces.flatMap((piece) => (piece.width <= widest ? [piece] : chopped(piece, widest, font, tracking))));

    const fits = (size: number) => {
        const paragraphs = texts.map((pieces) => fill(pieces, width / size, spaceWidth));
        return paragraphs.every((lines) => lines.every((line) => line.width * size <= width + 0.01))
            && paragraphs.reduce((sum, lines) => sum + lines.length, 0) <= maxLines
            && heightOf(paragraphs, size, leading, gap) <= height + 0.01;
    };
    let low = min;
    let high = max;
    if (fits(high)) low = high;
    // Halved until it is known to a pixel.
    while (high - low > 1) {
        const middle = (low + high) / 2;
        if (fits(middle)) low = middle;
        else high = middle;
    }
    const size = Math.floor(low);
    const paragraphs = texts.map((pieces) => balanced(pieces, width / size, spaceWidth));
    return { size, paragraphs, height: heightOf(paragraphs, size, leading, gap), width: Math.max(0, ...paragraphs.flat().map((line) => line.width * size)) };
}

/** A word that is wider than a line, cut where the lines end. */
function chopped(piece: Piece, room: number, font: FontMetrics, tracking: number): Piece[] {
    const parts: Piece[] = [];
    for (const segment of graphemesOf(piece.text)) {
        const width = measure(segment, font, tracking);
        const last = parts.at(-1);
        if (last && last.width + width <= room) {
            last.text += segment;
            last.width += width;
        } else {
            parts.push({ text: segment, width, space: parts.length === 0 && piece.space });
        }
    }
    return parts;
}
