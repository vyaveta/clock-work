/**
 * Appearance and editor preferences (Settings page). They're kept in this browser's localStorage,
 * like the light/dark theme, and `preferencesScript` applies them in <head> before the first paint,
 * so a page never flashes the defaults.
 */

export const PREFERENCES_KEY = "clockwork.preferences"

export const FONTS = [
    { id: "geist", label: "Geist", hint: "Clean and modern", family: "var(--font-geist)" },
    { id: "inter", label: "Inter", hint: "Neutral, made for screens", family: "var(--font-inter)" },
    { id: "jakarta", label: "Plus Jakarta Sans", hint: "Friendly and open", family: "var(--font-jakarta)" },
    { id: "plex", label: "IBM Plex Sans", hint: "Technical and precise", family: "var(--font-plex)" },
    { id: "atkinson", label: "Atkinson Hyperlegible", hint: "Designed to be easy to read", family: "var(--font-atkinson)" },
    { id: "system", label: "System", hint: "Your device's own font", family: "ui-sans-serif, system-ui, sans-serif" },
] as const

/** Olive is the hand-tuned default palette; the others are generated from a hue in globals.css. */
export const ACCENTS = [
    { id: "olive", label: "Olive", swatch: "oklch(0.6 0.1 120)" },
    { id: "teal", label: "Teal", swatch: "oklch(0.6 0.1 185)" },
    { id: "blue", label: "Blue", swatch: "oklch(0.58 0.14 255)" },
    { id: "violet", label: "Violet", swatch: "oklch(0.58 0.15 295)" },
    { id: "rose", label: "Rose", swatch: "oklch(0.6 0.15 12)" },
    { id: "amber", label: "Amber", swatch: "oklch(0.68 0.13 65)" },
] as const

export const TEXT_SIZES = [
    { id: "sm", label: "Small" },
    { id: "md", label: "Default" },
    { id: "lg", label: "Large" },
] as const

export const CANVAS_BACKGROUNDS = [
    { id: "dots", label: "Dots" },
    { id: "lines", label: "Grid" },
    { id: "none", label: "Plain" },
] as const

export type FontId = (typeof FONTS)[number]["id"]
export type AccentId = (typeof ACCENTS)[number]["id"]
export type TextSizeId = (typeof TEXT_SIZES)[number]["id"]
export type CanvasBackgroundId = (typeof CANVAS_BACKGROUNDS)[number]["id"]

export type Preferences = {
    font: FontId
    accent: AccentId
    textSize: TextSizeId
    reduceMotion: boolean
    snapToGrid: boolean
    minimap: boolean
    canvasBackground: CanvasBackgroundId
}

export const DEFAULT_PREFERENCES: Preferences = {
    font: "geist",
    accent: "olive",
    textSize: "md",
    reduceMotion: false,
    snapToGrid: false,
    minimap: true,
    canvasBackground: "dots",
}

const pick = <T extends string>(value: unknown, options: readonly { id: T }[], fallback: T): T =>
    options.some((option) => option.id === value) ? (value as T) : fallback

const flag = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback)

/** Saved preferences, with anything missing or unknown (an old or hand-edited value) set to its default. */
export function parsePreferences(raw: unknown): Preferences {
    const saved = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {}
    const d = DEFAULT_PREFERENCES
    return {
        font: pick(saved.font, FONTS, d.font),
        accent: pick(saved.accent, ACCENTS, d.accent),
        textSize: pick(saved.textSize, TEXT_SIZES, d.textSize),
        reduceMotion: flag(saved.reduceMotion, d.reduceMotion),
        snapToGrid: flag(saved.snapToGrid, d.snapToGrid),
        minimap: flag(saved.minimap, d.minimap),
        canvasBackground: pick(saved.canvasBackground, CANVAS_BACKGROUNDS, d.canvasBackground),
    }
}

export const isDefaultPreferences = (preferences: Preferences) =>
    (Object.keys(DEFAULT_PREFERENCES) as (keyof Preferences)[]).every((key) => preferences[key] === DEFAULT_PREFERENCES[key])

/** The <html> attributes globals.css styles. A default leaves its attribute off. */
export function preferenceAttributes(preferences: Preferences): Record<string, string | null> {
    return {
        "data-font": preferences.font === DEFAULT_PREFERENCES.font ? null : preferences.font,
        "data-accent": preferences.accent === DEFAULT_PREFERENCES.accent ? null : preferences.accent,
        "data-text-size": preferences.textSize === DEFAULT_PREFERENCES.textSize ? null : preferences.textSize,
        "data-motion": preferences.reduceMotion ? "reduce" : null,
    }
}

const others = (options: readonly { id: string }[], fallback: string) =>
    options.map((option) => option.id).filter((id) => id !== fallback)

/** Same rules as preferenceAttributes, as a dependency-free inline script for <head>. */
export const preferencesScript = `(function(){try{
var p=JSON.parse(localStorage.getItem(${JSON.stringify(PREFERENCES_KEY)})||"{}"),r=document.documentElement;
var m=${JSON.stringify({
    font: ["data-font", others(FONTS, DEFAULT_PREFERENCES.font)],
    accent: ["data-accent", others(ACCENTS, DEFAULT_PREFERENCES.accent)],
    textSize: ["data-text-size", others(TEXT_SIZES, DEFAULT_PREFERENCES.textSize)],
})};
for(var k in m){if(m[k][1].indexOf(p[k])>-1)r.setAttribute(m[k][0],p[k]);}
if(p.reduceMotion===true)r.setAttribute("data-motion","reduce");
}catch(e){}})();`
