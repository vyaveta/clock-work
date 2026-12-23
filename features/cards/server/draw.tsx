import "server-only";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { ImageResponse } from "next/og";
import { CardError, FIELDS, SHAPES, letterCount, listItems, type Card, type CardColors, type CardField, type CardShape, type FieldInfo } from "../lib/card";
import { channels, isLighter } from "../lib/colors";
import { themeOf, type Theme } from "../lib/themes";
import { withDrawableEmoji } from "./emoji";
import { fitText, leaveOut, type Fitted, type FontMetrics } from "./fit";
import { CardFetchError, NEEDED, loadFonts, type TextFonts } from "./fonts";
import { loadSharp } from "./image-library";
import { loadPhoto, samplePhoto } from "./photo";

/**
 * Draws a card. The words are measured and broken into lines here, as large as their room allows, then laid out with
 * next/og, which turns them into shapes: the picture looks the same on every machine, whatever fonts it has. The
 * result is a JPEG, the one format Instagram takes. Written up in documentation/IMAGE_CARD_NODE.md.
 */

/** One hundredth of a card's shorter side, about: every size below is in these, so a card keeps its proportions in every shape. */
const UNITS: Record<CardShape, number> = { portrait: 10.8, square: 10.8, story: 10.8, wide: 7.6 };

/** A story's top and bottom are covered by the app's own buttons. */
const MARGINS: Record<CardShape, { side: number; top: number; bottom: number }> = {
    portrait: { side: 8.6, top: 9, bottom: 8.4 },
    square: { side: 8.6, top: 8.6, bottom: 8 },
    story: { side: 8.6, top: 24, bottom: 27 },
    wide: { side: 8.6, top: 8.4, bottom: 7.6 },
};

const JPEG = { quality: 90, chromaSubsampling: "4:4:4" as const };

const fade = (hex: string, opacity: number) => `rgba(${channels(hex).join(", ")}, ${opacity})`;

type SceneFont = { family: string; weight: number; metrics: FontMetrics };

type Scene = {
    card: Card;
    theme: Theme;
    colors: CardColors;
    unit: number;
    width: number;
    height: number;
    /** Where words may be. */
    box: { left: number; top: number; width: number; height: number };
    title: SceneFont;
    body: SceneFont;
    /** There is a picture behind the words. */
    overPhoto: boolean;
};

const FILL: CSSProperties = { position: "absolute", left: 0, top: 0, right: 0, bottom: 0, display: "flex" };
const column = (extra: CSSProperties): CSSProperties => ({ display: "flex", flexDirection: "column", ...extra });

/** Text whose lines are already known. Nothing is left for the drawing to wrap. */
function Lines({ fitted, font, color, align, leading, tracking = 0, gap = 0 }: {
    fitted: Fitted;
    font: SceneFont;
    color: string;
    align: "left" | "center";
    leading: number;
    tracking?: number;
    gap?: number;
}) {
    return (
        <div style={column({ alignItems: align === "center" ? "center" : "flex-start", fontFamily: font.family, fontWeight: font.weight, fontSize: fitted.size, lineHeight: leading, letterSpacing: tracking * fitted.size, color })}>
            {fitted.paragraphs.map((lines, index) => (
                <div key={index} style={column({ alignItems: align === "center" ? "center" : "flex-start", marginTop: index ? gap * fitted.size : 0 })}>
                    {lines.map((line, at) => <div key={at} style={{ display: "flex", whiteSpace: "pre", height: fitted.size * leading }}>{line.text}</div>)}
                </div>
            ))}
        </div>
    );
}

/* ---------------------------------- behind the words ---------------------------------- */

function Decoration({ theme, colors, unit, width, height, overPhoto }: Scene): ReactNode {
    const { accent, text } = colors;
    if (theme.decor === "frame") {
        const inset = 3.4 * unit;
        return <div style={{ ...FILL, left: inset, top: inset, right: inset, bottom: inset, border: `${Math.max(2, 0.22 * unit)}px solid ${fade(text, overPhoto ? 0.45 : 0.28)}` }} />;
    }
    if (theme.decor === "bar") return <div style={{ position: "absolute", display: "flex", left: 0, top: 0, width, height: 2.4 * unit, backgroundColor: overPhoto ? accent : text }} />;
    if (theme.decor === "window") {
        return (
            <div style={{ position: "absolute", display: "flex", left: 8.6 * unit, top: 3.6 * unit }}>
                {[1, 0.6, 0.3].map((opacity) => <div key={opacity} style={{ display: "flex", width: 1.7 * unit, height: 1.7 * unit, marginRight: 1.1 * unit, borderRadius: 2 * unit, backgroundColor: fade(accent, opacity) }} />)}
            </div>
        );
    }
    // The rest are part of the background, and a picture is one already.
    if (overPhoto) return null;
    switch (theme.decor) {
        case "glow":
            return (
                <div style={FILL}>
                    <div style={{ ...FILL, backgroundImage: `radial-gradient(circle at 88% 6%, ${fade(accent, 0.42)} 0%, ${fade(accent, 0)} 46%)` }} />
                    <div style={{ ...FILL, backgroundImage: `radial-gradient(circle at 4% 100%, ${fade(accent, 0.2)} 0%, ${fade(accent, 0)} 42%)` }} />
                </div>
            );
        case "rings": {
            const across = Math.max(width, height);
            return (
                <div style={FILL}>
                    {[0.34, 0.58, 0.82, 1.06].map((part) => {
                        const size = across * part;
                        return <div key={part} style={{ position: "absolute", display: "flex", left: width - size / 2, top: height - size / 2, width: size, height: size, borderRadius: size, border: `${0.26 * unit}px solid ${fade(text, 0.15)}` }} />;
                    })}
                </div>
            );
        }
        case "blocks": {
            const size = 62 * unit;
            return (
                <div style={FILL}>
                    <div style={{ position: "absolute", display: "flex", left: width - size * 0.52, top: -size * 0.46, width: size, height: size, borderRadius: size, backgroundColor: fade(accent, 0.13) }} />
                    <div style={{ position: "absolute", display: "flex", left: -size * 0.42, top: height - size * 0.52, width: size * 0.9, height: size * 0.9, borderRadius: size, backgroundColor: fade("#ffffff", 0.42) }} />
                </div>
            );
        }
        default:
            return null;
    }
}

/* ---------------------------------- the words ---------------------------------- */

/** In capitals, the way each alphabet does it: "el" is for Greek, which then drops its accents, and changes nothing in the others. */
const upper = (words: string) => words.toLocaleUpperCase("el");
const capitals = (words: string, theme: Theme) => (theme.caps ? upper(words) : words);

/**
 * Height of a line of the main words, as a part of their size. Two accents on one letter ("ế") reach higher than any other
 * letter. On capitals every accent does, and those below one line ("Ş") can meet those above the next.
 */
function leadingOf(words: string, theme: Theme) {
    const apart = words.normalize("NFD");
    const two = /[\u0300-\u036f]{2}/.test(apart);
    if (!theme.caps) return theme.leading + (two ? 0.18 : 0);
    const below = /[\u0323-\u0331]/.test(apart);
    const above = /[\u0300-\u0322\u0332-\u036f]/.test(apart);
    return theme.leading + (two || (above && below) ? 0.26 : above || below ? 0.13 : 0);
}

/** The small line above the main words. */
function label(scene: Scene): { node: ReactNode; height: number } {
    const { card, theme, colors, unit, box, body } = scene;
    if (!card.label) return { node: null, height: 0 };
    const fitted = fitText(upper(card.label), { font: body.metrics, tracking: 0.12, width: box.width, height: 8 * unit, max: 2.9 * unit, min: 1.8 * unit, leading: 1.3, maxLines: 2 });
    return {
        node: <div style={{ display: "flex", marginBottom: 3.6 * unit, justifyContent: theme.align === "center" ? "center" : "flex-start" }}><Lines fitted={fitted} font={body} color={colors.accent} align={theme.align} leading={1.3} tracking={0.12} /></div>,
        height: fitted.height + 3.6 * unit,
    };
}

/** The name or handle at the bottom, with a short line in front of it unless the card's words already use one. */
function footer({ card, theme, colors, unit, box, body }: Scene, { line = true, above = 4 } = {}): { node: ReactNode; height: number } {
    if (!card.footer) return { node: null, height: 0 };
    const marked = line && theme.align === "left";
    const mark = 3.4 * unit;
    const fitted = fitText(card.footer, { font: body.metrics, width: box.width - (marked ? mark * 1.6 : 0), height: 6 * unit, max: 3.3 * unit, min: 1.8 * unit, leading: 1.3, maxLines: 1 });
    return {
        node: (
            <div style={{ display: "flex", alignItems: "center", justifyContent: theme.align === "center" ? "center" : "flex-start", marginTop: above * unit }}>
                {marked && <div style={{ display: "flex", width: mark, height: 0.5 * unit, marginRight: mark * 0.6, backgroundColor: colors.accent }} />}
                <Lines fitted={fitted} font={body} color={fade(colors.text, 0.82)} align="left" leading={1.3} />
            </div>
        ),
        height: fitted.height + above * unit,
    };
}

/** Everything between the margins: the words in their room, and the footer at the bottom. */
function Page({ scene, children, bottom, place }: { scene: Scene; children: ReactNode; bottom: ReactNode; place: "start" | "center" | "end" }) {
    const { box } = scene;
    return (
        <div style={column({ position: "absolute", left: box.left, top: box.top, width: box.width, height: box.height })}>
            <div style={column({ flexGrow: 1, justifyContent: place === "center" ? "center" : place === "end" ? "flex-end" : "flex-start" })}>{children}</div>
            {bottom}
        </div>
    );
}

/** How large the main words may get, in units. A few words may be up to twice as large as a sentence. */
const TITLE_MAX: Record<CardShape, number> = { portrait: 13, square: 12, story: 14, wide: 11.5 };
const largest = (words: string, max: number) => max * Math.min(1.9, Math.max(1, 2.1 - letterCount(words) / 40));

function headline(scene: Scene) {
    const { card, theme, colors, unit, box, title, body } = scene;
    const top = label(scene);
    const bottom = footer(scene);
    const room = box.height - top.height - bottom.height;
    const sentence = card.text ? fitText(card.text, { font: body.metrics, width: box.width, height: room * 0.38, max: 4.4 * unit, min: 2.2 * unit, leading: 1.45 }) : null;
    const gap = sentence ? 4.4 * unit : 0;
    const leading = leadingOf(card.title, theme);
    const words = fitText(capitals(card.title, theme), { font: title.metrics, tracking: theme.tracking, width: box.width, height: room - gap - (sentence?.height ?? 0), max: largest(card.title, TITLE_MAX[card.shape]) * unit, min: 2.6 * unit, leading });
    return (
        <Page scene={scene} bottom={bottom.node} place={theme.align === "center" ? "center" : scene.overPhoto ? "end" : "start"}>
            {top.node}
            <Lines fitted={words} font={title} color={colors.text} align={theme.align} leading={leading} tracking={theme.tracking} />
            {sentence && <div style={{ display: "flex", justifyContent: theme.align === "center" ? "center" : "flex-start", marginTop: gap }}><Lines fitted={sentence} font={body} color={fade(colors.text, 0.84)} align={theme.align} leading={1.45} /></div>}
        </Page>
    );
}

function quote(scene: Scene) {
    const { card, theme, colors, unit, box, title, body } = scene;
    const bottom = footer(scene, { line: !card.text, above: 6 });
    const room = box.height - bottom.height;
    const mark = card.shape === "wide" ? 7 * unit : 10 * unit;
    const markGap = card.shape === "wide" ? 3.2 * unit : 5 * unit;
    const by = card.text ? fitText(card.text, { font: body.metrics, width: box.width - 8 * unit, height: 12 * unit, max: 4 * unit, min: 2.2 * unit, leading: 1.35, maxLines: 2 }) : null;
    const gap = by ? 5 * unit : 0;
    // Many words in capitals are hard to read.
    const words = card.title.length > 140 ? card.title : capitals(card.title, theme);
    const leading = leadingOf(card.title, theme) + 0.06;
    const fitted = fitText(words, {
        font: title.metrics, tracking: theme.tracking, width: box.width, height: room - mark * 0.78 - markGap - gap - (by?.height ?? 0), max: largest(card.title, TITLE_MAX[card.shape] - 2.5) * unit, min: 2.4 * unit,
        leading, gap: 0.4,
    });
    const centered = theme.align === "center";
    return (
        <Page scene={scene} bottom={bottom.node} place="center">
            <div style={{ display: "flex", justifyContent: centered ? "center" : "flex-start", marginBottom: markGap }}>
                <svg width={mark} height={mark * 0.78} viewBox="0 0 50 39"><path fill={colors.accent} d="M10.5 0h11L16 17.5h5.5V39H0V21.5zM39 0h11l-5.5 17.5H50V39H28.500V21.5z" /></svg>
            </div>
            <Lines fitted={fitted} font={title} color={colors.text} align={theme.align} leading={leading} tracking={theme.tracking} gap={0.4} />
            {by && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: centered ? "center" : "flex-start", marginTop: gap }}>
                    {!centered && <div style={{ display: "flex", width: 5 * unit, height: 0.4 * unit, marginRight: 2.6 * unit, backgroundColor: colors.accent }} />}
                    <Lines fitted={by} font={body} color={centered ? colors.accent : fade(colors.text, 0.86)} align={theme.align} leading={1.35} />
                </div>
            )}
        </Page>
    );
}

function bigNumber(scene: Scene) {
    const { card, theme, colors, unit, box, title, body } = scene;
    const top = label(scene);
    const bottom = footer(scene);
    const room = box.height - top.height - bottom.height;
    const meaning = card.text ? fitText(card.text, { font: body.metrics, width: box.width, height: room * 0.42, max: 6 * unit, min: 2.4 * unit, leading: 1.36 }) : null;
    const gap = meaning ? 3 * unit : 0;
    const leading = 1.06;
    const words = fitText(card.title, { font: title.metrics, tracking: theme.tracking, width: box.width, height: room - gap - (meaning?.height ?? 0), max: 46 * unit, min: 5 * unit, leading, maxLines: 1 });
    return (
        <Page scene={scene} bottom={bottom.node} place="center">
            {top.node}
            <Lines fitted={words} font={title} color={colors.accent} align={theme.align} leading={leading} tracking={theme.tracking} />
            {meaning && <div style={{ display: "flex", justifyContent: theme.align === "center" ? "center" : "flex-start", marginTop: gap }}><Lines fitted={meaning} font={body} color={colors.text} align={theme.align} leading={1.36} /></div>}
        </Page>
    );
}

function list(scene: Scene) {
    const { card, theme, colors, unit, box, title, body } = scene;
    const top = label(scene);
    // Further from the last item than the items are from each other, so it doesn't look like one of them.
    const bottom = footer(scene, { above: card.shape === "wide" ? 5 : 7.5 });
    const room = box.height - top.height - bottom.height;
    const items = listItems(card.text);
    const headingLeading = leadingOf(card.title, theme);
    const heading = fitText(capitals(card.title, theme), { font: title.metrics, tracking: theme.tracking, width: box.width, height: room * 0.3, max: largest(card.title, 8.6) * unit, min: 2.6 * unit, leading: headingLeading });
    const gap = 5 * unit;
    const markers = 7.6 * unit;
    const leading = 1.34;
    const least = 0.62;
    // A few items may be larger, so the card isn't half empty.
    const few = Math.max(0, 5 - items.length);
    const space = room - heading.height - gap;
    const fitted = fitText(items.join("\n"), { font: body.metrics, width: box.width - markers, height: space, max: (5.2 + few * 0.5) * unit, min: 1.7 * unit, leading, gap: least });
    // Room that is left goes between the items: up to twice the least, a little more for a few.
    const between = items.length > 1 ? least + Math.min(least * (1 + few * 0.2), Math.max(0, space - fitted.height) / fitted.size / (items.length - 1)) : least;
    const digit = Math.min(fitted.size * 1.06, 4.8 * unit);
    return (
        <Page scene={scene} bottom={bottom.node} place={theme.align === "center" ? "center" : "start"}>
            {top.node}
            <div style={{ display: "flex", justifyContent: theme.align === "center" ? "center" : "flex-start", marginBottom: gap }}>
                <Lines fitted={heading} font={title} color={colors.text} align={theme.align} leading={headingLeading} tracking={theme.tracking} />
            </div>
            {/* In a centered look the items are centered together: each still begins where the others do. */}
            <div style={column({ alignSelf: theme.align === "center" ? "center" : "flex-start", width: markers + fitted.width })}>
                {fitted.paragraphs.map((lines, index) => (
                    <div key={index} style={{ display: "flex", marginTop: index ? between * fitted.size : 0 }}>
                        <div style={{ display: "flex", flexShrink: 0, width: markers, height: fitted.size * leading, alignItems: "center", fontFamily: title.family, fontWeight: title.weight, fontSize: digit, lineHeight: 1, color: colors.accent }}>{String(index + 1)}</div>
                        <Lines fitted={{ ...fitted, paragraphs: [lines] }} font={body} color={fade(colors.text, 0.92)} align="left" leading={leading} />
                    </div>
                ))}
            </div>
        </Page>
    );
}

/** The picture itself. With words, it gets darker towards the bottom, where they are. */
function photo(scene: Scene) {
    const { card, theme, unit, box, title } = scene;
    if (!card.title && !card.footer) return null;
    const onDark: Scene = { ...scene, theme: { ...theme, align: "left" }, colors: { background: "#000000", text: "#ffffff", accent: "#ffffff" } };
    const bottom = footer(onDark);
    const leading = leadingOf(card.title, theme);
    const words = card.title ? fitText(capitals(card.title, theme), { font: title.metrics, tracking: theme.tracking, width: box.width, height: box.height * 0.5, max: largest(card.title, TITLE_MAX[card.shape] - 3) * unit, min: 2.6 * unit, leading }) : null;
    return (
        <div style={FILL}>
            <div style={{ ...FILL, backgroundImage: `linear-gradient(180deg, rgba(0, 0, 0, 0) ${words ? 34 : 70}%, rgba(0, 0, 0, ${words ? 0.78 : 0.55}) 100%)` }} />
            <Page scene={onDark} bottom={bottom.node} place="end">
                {words && <Lines fitted={words} font={title} color="#ffffff" align="left" leading={leading} tracking={theme.tracking} />}
            </Page>
        </div>
    );
}

const DRAWN_BY = { headline, quote, number: bigNumber, list, photo } satisfies Record<Card["layout"], (scene: Scene) => ReactElement | null>;

/* ---------------------------------- the picture ---------------------------------- */

type DrawingFont = { name: string; data: ArrayBuffer; weight: 400 | 500 | 600 | 700 | 800; style: "normal" };

/** The name each of a text's fonts goes by while drawing: the look's own name, and the same with a number for the others. */
const nameOf = ({ family }: Theme["title"], index: number) => (index ? `${family} ${index + 1}` : family);

/** A text's fonts as one: each letter is measured, and drawn, in the first that has it. */
const sceneFont = (choice: Theme["title"], { fonts }: TextFonts): SceneFont => ({
    family: (fonts.length ? fonts : [null]).map((_, index) => nameOf(choice, index)).join(", "),
    weight: choice.weight,
    metrics: {
        // No font at all: every letter's width is then a guess on the wide side, so nothing runs off the card.
        widthOf: (code) => {
            for (const { metrics } of fonts) {
                const width = metrics.widthOf(code);
                if (width !== null) return width;
            }
            return null;
        },
    },
});

/** The same list for the same fonts: they are then read once, not for every card. */
const fontLists = new Map<string, DrawingFont[]>();

function fontList(theme: Theme, title: TextFonts, body: TextFonts) {
    const list = () => [[theme.title, title] as const, [theme.body, body] as const].flatMap(([choice, { fonts }]) =>
        fonts.map(({ data }, index): DrawingFont => ({ name: nameOf(choice, index), data, weight: choice.weight as DrawingFont["weight"], style: "normal" })));
    const names = [...title.fonts, null, ...body.fonts].map((font) => (font ? font.name : "/"));
    // Fonts with only the letters of one text are of no use to the next.
    if (names.includes(null)) return list();
    const key = `${theme.id}: ${names.join(", ")}`;
    let known = fontLists.get(key);
    if (!known) fontLists.set(key, known = list());
    return known;
}

/** A card without the signs that no font has. A letter, a number or a currency sign that none has stops it: without it, the card would say something else. */
function withDrawableLetters(card: Card, lacking: Record<CardField, Set<string>>): Card {
    const words: Partial<Record<CardField, string>> = {};
    for (const [key, { name }] of Object.entries(FIELDS[card.layout]) as [CardField, FieldInfo][]) {
        const missing = lacking[key];
        if (!missing.size) continue;
        const needed = [...new Set(card[key])].filter((character) => missing.has(character) && NEEDED.test(character));
        if (needed.length) throw new CardError(`The ${name} has ${needed.length > 1 ? "characters" : "a character"} that can't be drawn: ${needed.slice(0, 5).join(" ")}`, key);
        words[key] = leaveOut(card[key], (part) => [...part].some((character) => missing.has(character)));
    }
    return { ...card, ...words };
}

async function toPng(element: ReactElement, width: number, height: number, fonts: DrawingFont[]) {
    // Without a list, next/og uses the font it comes with. An empty list would be an error.
    const response = new ImageResponse(element, { width, height, ...(fonts.length ? { fonts } : {}) });
    return Buffer.from(await response.arrayBuffer());
}

export type DrawnCard = {
    jpeg: Buffer;
    width: number;
    height: number;
    /** False when something could not be fetched and the card is a plainer one than asked for: it should not be kept for long. */
    complete: boolean;
};

export type DrawOptions = {
    /**
     * The card comes from its own address, so its picture was fine when it was made. If the picture is gone since, the
     * card is drawn on the look's own background: better than a post with nothing in it.
     */
    fromLink?: boolean;
    /** Shows a made-up picture where the card has none yet: for a preview. */
    sample?: boolean;
};

/** Draws a card as a JPEG. Expects a card that went through prepareCard. Throws a CardPhotoError when its picture can't be used, a CardFetchError when its letters can't be had right now, and a CardError when they can't be drawn at all. */
export async function drawCard(original: Card, { fromLink = false, sample = false }: DrawOptions = {}): Promise<DrawnCard> {
    const sharp = await loadSharp();
    const { title: titleText, text, label: labelText, footer: footerText } = original;
    const emoji = await withDrawableEmoji({ title: titleText, text, label: labelText, footer: footerText });
    const asked: Card = { ...original, ...emoji.texts };
    const { width, height } = SHAPES[asked.shape];
    const theme = themeOf(asked.theme);
    const size = { width, height, fit: asked.layout === "photo" ? asked.photoFit : "fill" } as const;
    const [title, body, background] = await Promise.all([
        // The fonts for large words are drawn bold even where they are called regular.
        loadFonts(`${asked.title}${capitals(asked.title, theme)}`, theme.title, 700),
        loadFonts(`${asked.text}${asked.footer}${asked.label}${upper(asked.label)}`, theme.body, 500),
        asked.photo ? loadPhoto(asked.photo, size, fromLink).catch((error: unknown) => {
            if (fromLink && asked.layout !== "photo") return null;
            throw error;
        }) : sample ? samplePhoto(size) : null,
    ]);
    const card = withDrawableLetters(asked, { title: title.lacking, text: body.lacking, label: body.lacking, footer: body.lacking });
    const main = FIELDS[card.layout].title;
    if (main?.required && !card.title) {
        if (!emoji.complete) throw new CardFetchError("The emoji of this card can't be fetched right now. Try again in a few minutes.");
        throw new CardError(`The ${main.name} has nothing in it that can be drawn. Add some words.`, "title");
    }

    const unit = UNITS[card.shape];
    const margin = MARGINS[card.shape];
    const box = { left: margin.side * unit, top: margin.top * unit, width: width - 2 * margin.side * unit, height: height - (margin.top + margin.bottom) * unit };
    const scene: Scene = {
        card, theme, unit, width, height, box,
        colors: card.colors ?? theme.colors,
        title: sceneFont(theme.title, title),
        body: sceneFont(theme.body, body),
        overPhoto: Boolean(background),
    };
    const { background: base } = scene.colors;
    // The picture is made darker for light words (lighter for dark ones), then covered with the background's colour: words
    // that can be read on the plain background can then be read on any picture.
    const shade = isLighter(scene.colors.text, base) ? "0, 0, 0" : "255, 255, 255";
    const behind = background
        ? { backgroundImage: `linear-gradient(180deg, ${fade(base, 0.62)} 0%, ${fade(base, 0.84)} 100%), linear-gradient(180deg, rgba(${shade}, 0.4) 0%, rgba(${shade}, 0.4) 100%)` }
        : { backgroundColor: base, ...(theme.background2 && !card.colors ? { backgroundImage: `linear-gradient(155deg, ${base} 0%, ${theme.background2} 100%)` } : {}) };

    const words = DRAWN_BY[card.layout](scene);
    const element = (
        <div style={{ position: "relative", display: "flex", width: "100%", height: "100%", ...(card.layout === "photo" ? {} : behind) }}>
            {card.layout !== "photo" && Decoration(scene)}
            {words}
        </div>
    );
    const complete = emoji.complete && title.complete && body.complete && (!card.photo || Boolean(background));
    const fonts = fontList(theme, title, body);

    if (!background) return { jpeg: await sharp(await toPng(element, width, height, fonts)).jpeg(JPEG).toBuffer(), width, height, complete };
    const picture = sharp(background, { raw: { width, height, channels: 3 } });
    if (words) picture.composite([{ input: await toPng(element, width, height, fonts) }]);
    return { jpeg: await picture.jpeg(JPEG).toBuffer(), width, height, complete };
}
