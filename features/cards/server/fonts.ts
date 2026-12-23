import "server-only";
import type { FontChoice } from "../lib/themes";
import { graphemesOf, isEmoji, readMetrics, type FontMetrics } from "./fit";

/**
 * The fonts cards are drawn with. They come from Google Fonts, whole, so nothing about a card's words is sent there,
 * and are kept by Next's cache: a font is downloaded once, not once per card. When Google Fonts can't be reached the
 * card is still drawn, in the plain font that ships with Next.
 */

export type LoadedFont = {
    data: ArrayBuffer;
    metrics: FontMetrics;
    /** Which font it is, or null when it holds only a few letters. */
    name: string | null;
};

/** Something a card is drawn with can't be fetched right now. It may work on a later try. */
export class CardFetchError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "CardFetchError";
    }
}

const TIMEOUT_MS = 6_000;
const MAX_FONT_BYTES = 4 * 1024 * 1024;
/** Google Fonts answers an old browser with TrueType files. A new one gets WOFF2, which can't be drawn with. */
const OLD_BROWSER = "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_8; de-at) AppleWebKit/533.21.1 (KHTML, like Gecko) Version/5.0.5 Safari/533.21.1";

const loaded = new Map<string, Promise<LoadedFont | null>>();

/**
 * Takes the joined letters ("tt", "fi") out of a font. The drawing adds up the letters of a word to place the next one,
 * so a pair drawn as one, narrower shape would leave a gap after its word. The table that lists them is not removed,
 * only given a name nothing looks for.
 */
function withoutJoinedLetters(data: ArrayBuffer) {
    const view = new DataView(data);
    for (let index = 0; index < view.getUint16(4); index++) {
        const at = 12 + index * 16;
        if (view.getUint32(at) === 0x47535542 /* GSUB */) view.setUint32(at, 0x5f535542);
    }
    return data;
}

/** A whole font, or the part of it with only some letters: null when it has none of those. */
async function download({ family, weight }: FontChoice, letters?: string): Promise<LoadedFont | null> {
    const request = (url: string, headers?: Record<string, string>) => fetch(url, { headers, cache: letters ? "no-store" : "force-cache", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const css = await request(
        `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}:wght@${weight}${letters ? `&text=${encodeURIComponent(letters)}` : ""}`,
        { "user-agent": OLD_BROWSER },
    );
    if (!css.ok) throw new Error(`Google Fonts answered ${css.status} for ${family}.`);
    const file = /src: url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\) format\('truetype'\)/.exec(await css.text())?.[1];
    if (!file) throw new Error(`Google Fonts has no TrueType file for ${family} ${weight}.`);
    const response = await request(file);
    // How Google Fonts says that the font has none of the letters.
    if (letters && response.status === 400) return null;
    if (!response.ok) throw new Error(`Google Fonts answered ${response.status} for the file of ${family}.`);
    const data = await response.arrayBuffer();
    if (data.byteLength > MAX_FONT_BYTES) throw new Error(`The file of ${family} is too large.`);
    return { data: withoutJoinedLetters(data), metrics: readMetrics(data), name: letters ? null : `${family} ${weight}` };
}

const report = (font: string, error: unknown) => console.warn("A card's font could not be loaded", { font, reason: error instanceof Error ? error.message : String(error) });

/** A font, or null when it can't be had right now. A failure is not remembered, so the next card tries again. */
export async function loadFont(choice: FontChoice): Promise<LoadedFont | null> {
    const key = `${choice.family} ${choice.weight}`;
    let font = loaded.get(key);
    if (!font) {
        font = download(choice);
        loaded.set(key, font);
        font.catch(() => loaded.delete(key));
    }
    try {
        return await font;
    } catch (error) {
        report(key, error);
        return null;
    }
}

/** Has these three alphabets whole, and most symbols: it stands in for what a look's own font does not have. */
const STAND_IN = "Inter";
const ALPHABETS = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]/u;
/** What a text can't do without: a word is misspelt without one of its letters, and a price means something else without its sign. */
export const NEEDED = /[\p{L}\p{N}\p{Sc}]/u;
/** Those the font that ships with Next has. */
const BUILT_IN = /[\p{Script=Latin}\p{Script=Cyrillic}\d¹²³¼½¾$€£¥₹₴₱฿₪]/u;
/** Chinese, Japanese and Korean letters, and the marks that go with them. */
const EAST_ASIAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}\u3000-\u303f\uff00-\uffef]/u;
const OTHERS: [family: string, letters: RegExp][] = [
    ["Noto Sans Georgian", /\p{Script=Georgian}/u],
    ["Noto Sans Armenian", /\p{Script=Armenian}/u],
    ["Noto Sans Ethiopic", /\p{Script=Ethiopic}/u],
    ["Noto Sans Symbols 2", /[\p{S}\p{P}]/u],
];

/** Spaces, and characters that only join or change what is around them: they need no shape in a font. */
const SHAPELESS = /[\s\p{C}\u20e3\ufe00-\ufe0f]/u;

export type TextFonts = {
    /** In the order they are asked for each letter. Empty when the look's font can't be had: the one that ships with Next is used then. */
    fonts: LoadedFont[];
    /** Characters that none of them has. */
    lacking: Set<string>;
    /** False when a font could not be fetched, so the card may look better another time. */
    complete: boolean;
};

/**
 * The fonts a text is drawn with: the look's own, and others for the letters it does not have, `boldness` or heavier. A
 * whole font for Chinese is several megabytes, so past the stand-in they are asked for with only the letters needed: each
 * once and sorted, so that what is sent says which letters they are and not what was written.
 *
 * Throws a CardFetchError when the letters of a word can't be had right now: a card full of empty boxes is worse than none.
 */
export async function loadFonts(text: string, choice: FontChoice, boldness: number): Promise<TextFonts> {
    const letters = [...new Set(graphemesOf(text).filter((part) => !isEmoji(part)).join(""))].filter((letter) => !SHAPELESS.test(letter));
    const later = (missing: string[]) => {
        if (missing.some((letter) => NEEDED.test(letter))) throw new CardFetchError("The letters of this text can't be fetched from Google Fonts right now. Try again in a few minutes.");
    };
    const own = await loadFont(choice);
    if (!own) {
        later(letters.filter((letter) => !BUILT_IN.test(letter)));
        return { fonts: [], lacking: new Set(), complete: false };
    }

    const lackedBy = (font: LoadedFont, wanted: string[]) => wanted.filter((letter) => font.metrics.widthOf(letter.codePointAt(0)!) === null);
    const missing = lackedBy(own, letters);
    if (!missing.length) return { fonts: [own], lacking: new Set(), complete: true };
    const weight = Math.max(choice.weight, boldness);
    const standIn = await loadFont({ family: STAND_IN, weight });
    let rest = standIn ? lackedBy(standIn, missing) : missing;
    const fonts = standIn && rest.length < missing.length ? [own, standIn] : [own];
    // Some of a word's letters in one font and some in another looks like a mistake, so the whole text is in the stand-in then.
    if (missing.some((letter) => ALPHABETS.test(letter) && !rest.includes(letter))) fonts.reverse();

    const eastAsian = /\p{Script=Hangul}/u.test(text) ? "Noto Sans KR" : /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) ? "Noto Sans JP" : "Noto Sans SC";
    const families = new Map<string, string>();
    for (const letter of rest.sort()) {
        const family = EAST_ASIAN.test(letter) ? eastAsian : OTHERS.find(([, others]) => others.test(letter))?.[0] ?? "Noto Sans";
        families.set(family, (families.get(family) ?? "") + letter);
    }
    let complete = standIn !== null;
    for (const font of await Promise.all([...families].map(([family, some]) => download({ family, weight: family === "Noto Sans Symbols 2" ? 400 : weight }, some).catch((error: unknown) => {
        report(`${family} ${weight}`, error);
        complete = false;
        return null;
    })))) {
        if (!font) continue;
        fonts.push(font);
        rest = lackedBy(font, rest);
    }
    if (!complete) later(rest);
    return { fonts, lacking: new Set(rest), complete };
}
