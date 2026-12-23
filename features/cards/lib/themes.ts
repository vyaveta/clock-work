import type { CardColors } from "./card";

/**
 * The looks a card can have. Each one is a set of colours, two free fonts and a way of decorating the background. The
 * fonts are from Google Fonts (all under the Open Font License, free for any use) and are fetched when a card is drawn.
 */

export type FontChoice = { family: string; weight: number };

/** What is drawn behind the words. */
export type Decor = "none" | "glow" | "frame" | "blocks" | "window" | "bar" | "rings";

export type Theme = {
    id: string;
    label: string;
    colors: CardColors;
    /** A second background colour: the background then runs from one to the other. */
    background2?: string;
    title: FontChoice;
    body: FontChoice;
    /** Headlines and labels in capitals. */
    caps?: boolean;
    align: "left" | "center";
    /** Space between the lines of the main words, in lines. */
    leading: number;
    /** Space between its letters, as a part of their size. */
    tracking: number;
    decor: Decor;
};

export const THEMES = [
    {
        id: "midnight", label: "Midnight", colors: { background: "#0b1030", text: "#f4f6ff", accent: "#8ea2ff" }, background2: "#241a5e",
        title: { family: "Plus Jakarta Sans", weight: 800 }, body: { family: "Plus Jakarta Sans", weight: 500 }, align: "left", leading: 1.14, tracking: -0.012, decor: "glow",
    },
    {
        id: "paper", label: "Paper", colors: { background: "#f5efe3", text: "#231d16", accent: "#b4431b" },
        title: { family: "Fraunces", weight: 600 }, body: { family: "Inter", weight: 500 }, align: "left", leading: 1.14, tracking: -0.015, decor: "frame",
    },
    {
        id: "sunset", label: "Sunset", colors: { background: "#dc4a30", text: "#ffffff", accent: "#ffeab3" }, background2: "#7d1b5f",
        title: { family: "Outfit", weight: 700 }, body: { family: "Outfit", weight: 500 }, align: "center", leading: 1.12, tracking: -0.015, decor: "rings",
    },
    {
        id: "poster", label: "Poster", colors: { background: "#ffd21f", text: "#141414", accent: "#b71c0a" },
        title: { family: "Anton", weight: 400 }, body: { family: "Space Grotesk", weight: 500 }, caps: true, align: "left", leading: 1.12, tracking: 0, decor: "bar",
    },
    {
        id: "forest", label: "Forest", colors: { background: "#12382b", text: "#f7f3dc", accent: "#e2b64a" },
        title: { family: "DM Serif Display", weight: 400 }, body: { family: "Plus Jakarta Sans", weight: 500 }, align: "center", leading: 1.14, tracking: -0.005, decor: "frame",
    },
    {
        id: "blush", label: "Blush", colors: { background: "#ffe3e8", text: "#4a1029", accent: "#b81d53" }, background2: "#ffd3bf",
        title: { family: "Nunito", weight: 800 }, body: { family: "Nunito", weight: 600 }, align: "center", leading: 1.18, tracking: -0.01, decor: "blocks",
    },
    {
        id: "terminal", label: "Terminal", colors: { background: "#0b0f0c", text: "#dcfce3", accent: "#3ee07c" },
        title: { family: "JetBrains Mono", weight: 800 }, body: { family: "JetBrains Mono", weight: 500 }, align: "left", leading: 1.24, tracking: -0.03, decor: "window",
    },
    {
        id: "plain", label: "Plain", colors: { background: "#ffffff", text: "#0d0d0f", accent: "#2457ff" },
        title: { family: "Inter", weight: 800 }, body: { family: "Inter", weight: 500 }, align: "left", leading: 1.12, tracking: -0.022, decor: "none",
    },
] as const satisfies Theme[];

export type ThemeId = (typeof THEMES)[number]["id"];
export const THEME_IDS = THEMES.map((theme) => theme.id) as ThemeId[];
export const themeOf = (id: string): Theme => THEMES.find((theme) => theme.id === id) ?? THEMES[0];
