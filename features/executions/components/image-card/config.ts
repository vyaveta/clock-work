import { isWebAddress } from "@/features/assets/lib/links";
import {
    CARD_SHAPES, CardError, DEFAULT_CARD, FIELDS, LAYOUTS, LAYOUT_LABELS, SHAPES, isColor, prepareCard,
    type Card, type CardColors, type CardField, type CardLayout, type CardShape,
} from "@/features/cards/lib/card";
import { THEME_IDS, themeOf, type ThemeId } from "@/features/cards/lib/themes";
import { resultNameProblem, textOf } from "@/features/chat/rules";

/** Image card settings, shared by the dialog, the canvas card and the run. Written up in documentation/IMAGE_CARD_NODE.md. */
export type ImageCardData = Omit<Card, "colors"> & {
    variableName: string
    /** Use the colours below in place of the look's own. */
    ownColors: boolean
    colors: CardColors
}

export const DEFAULT_VARIABLE = "card";

/** A step's saved settings, with anything missing or of the wrong kind replaced by the default. */
export function toImageCardData(raw: unknown): ImageCardData {
    const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const theme = THEME_IDS.includes(data.theme as ThemeId) ? data.theme as ThemeId : DEFAULT_CARD.theme;
    const colors = data.colors && typeof data.colors === "object" ? data.colors as Record<string, unknown> : {};
    const color = (name: keyof CardColors) => (isColor(colors[name]) ? colors[name] : themeOf(theme).colors[name]);
    return {
        variableName: textOf(data.variableName, DEFAULT_VARIABLE),
        layout: LAYOUTS.includes(data.layout as CardLayout) ? data.layout as CardLayout : DEFAULT_CARD.layout,
        shape: CARD_SHAPES.includes(data.shape as CardShape) ? data.shape as CardShape : DEFAULT_CARD.shape,
        theme,
        title: textOf(data.title),
        text: textOf(data.text),
        label: textOf(data.label),
        footer: textOf(data.footer),
        photo: textOf(data.photo),
        photoFit: data.photoFit === "whole" ? "whole" : "fill",
        ownColors: data.ownColors === true,
        colors: { background: color("background"), text: color("text"), accent: color("accent") },
    };
}

export const HAS_VARIABLE = /\{\{[^{}]*\}\}/;

/** The card that settings describe. `fill` puts in the values of variables; only what the layout shows is asked for. */
export function toCard(data: ImageCardData, fill: (template: string, field: CardField | "photo") => string): Card {
    const words = (field: CardField) => (FIELDS[data.layout][field] ? fill(data[field], field) : "");
    return {
        layout: data.layout,
        shape: data.shape,
        theme: data.theme,
        title: words("title"),
        text: words("text"),
        label: words("label"),
        footer: words("footer"),
        photo: fill(data.photo.trim(), "photo").trim(),
        photoFit: data.photoFit,
        colors: data.ownColors ? data.colors : null,
    };
}

export type ImageCardField = "variableName" | CardField | "photo";

/** The first thing wrong with a step's settings, or null. Used by the dialog and by the run. */
export function imageCardProblem(data: ImageCardData): { field: ImageCardField; message: string } | null {
    const photo = data.photo.trim();
    if (photo && !HAS_VARIABLE.test(photo) && !isWebAddress(photo)) return { field: "photo", message: "Use the picture's full web address, starting with https://, or a variable." };
    try {
        // What a variable holds is only known when the workflow runs, so it stands for some text here.
        prepareCard(toCard(data, (template) => (HAS_VARIABLE.test(template) ? "…" : template)));
    } catch (error) {
        if (error instanceof CardError) return { field: error.field ?? "title", message: error.message };
        throw error;
    }
    const name = resultNameProblem(data.variableName);
    return name ? { field: "variableName", message: name } : null;
}

const VARIABLE = /\{\{([^{}]*)\}\}/g;
const ONLY_VARIABLES = /^\s*(?:\{\{[^{}]*\}\}\s*)+$/;

/**
 * The card a preview shows. Where words are missing or only known when the workflow runs, sample words stand in for
 * them, and a made-up picture for the photo, so the look can be judged before anything has run.
 */
export function previewCard(data: ImageCardData): { card: Card; sampleWords: boolean; samplePhoto: boolean } {
    let sampleWords = false;
    const card = toCard(data, (template, field) => {
        const varies = HAS_VARIABLE.test(template);
        if (field === "photo") return varies ? "" : template;
        const { placeholder, required } = FIELDS[data.layout][field]!;
        if (!template.trim()) {
            sampleWords ||= Boolean(required);
            return required ? placeholder : "";
        }
        if (!varies) return template;
        sampleWords = true;
        // A number is only a few characters, and a block such as {{#each}} could give anything.
        if (ONLY_VARIABLES.test(template) || /\{\{\s*[#/^]/.test(template) || (data.layout === "number" && field === "title")) return placeholder;
        return template.replace(VARIABLE, (_, path: string) => `‹${path.trim().split(".").at(-1)}›`);
    });
    return { card, sampleWords, samplePhoto: !card.photo && (data.layout === "photo" || HAS_VARIABLE.test(data.photo)) };
}

/** What later steps can read. */
export const IMAGE_CARD_FIELDS: [path: string, description: string][] = [
    ["url", "Web address of the picture. Put it in a post's image link"],
    ["alt", "What the picture says, for people who can't see it"],
    ["name", "A file name for it, made from its words"],
    ["width", "Width in pixels"],
    ["height", "Height in pixels"],
    ["mimeType", "Always image/jpeg, the format Instagram takes"],
    ["sizeBytes", "Size in bytes"],
    ["public", "true when the address works from the internet, which Instagram needs"],
];

/** The line under the step on the canvas. */
export function describeImageCard(data: ImageCardData) {
    if (imageCardProblem(data)) return "Double-click to set up";
    const look = data.layout === "photo" ? "" : ` · ${data.ownColors ? "Own colours" : themeOf(data.theme).label}`;
    return `${LAYOUT_LABELS[data.layout]}${look} · ${SHAPES[data.shape].ratio}`;
}
