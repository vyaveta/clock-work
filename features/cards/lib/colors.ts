/** Colours written as #rrggbb: what they are made of, and whether two of them can be told apart. */

export const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** How bright a colour looks, from 0 (black) to 1 (white). */
function luminance(hex: string) {
    const [red, green, blue] = channels(hex).map((value) => (value <= 10 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** The contrast of two colours as the web's accessibility rules count it: 1 (the same) to 21. Large words need 3. */
export function contrast(one: string, other: string) {
    const [bright, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a);
    return (bright + 0.05) / (dark + 0.05);
}

/** Whether the first colour is the lighter one. */
export const isLighter = (one: string, other: string) => luminance(one) > luminance(other);
