import "server-only";
import { graphemesOf, isEmoji, leaveOut } from "./fit";

/**
 * Emoji are drawn as pictures from Twemoji, which next/og fetches one by one while it draws. One that the set does not
 * have (it ends with the emoji of 2021) would leave a hole in the text, and one that can't be fetched would fail the
 * whole card, so both are taken out of the words first.
 */

/** The set next/og uses unless it is told otherwise. */
const PICTURES = "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/";
const TIMEOUT_MS = 4_000;

/** The name of an emoji's picture, such as "1f1ee-1f1f3" for a flag. */
const pictureName = (emoji: string) => [...(emoji.includes("\u200d") ? emoji : emoji.replace(/\ufe0f/g, ""))].map((part) => part.codePointAt(0)!.toString(16)).join("-");

const known = new Map<string, boolean>();

/** Whether the set has an emoji. Null when that can't be found out right now. */
async function hasPicture(emoji: string): Promise<boolean | null> {
    const name = pictureName(emoji);
    const before = known.get(name);
    if (before !== undefined) return before;
    try {
        const { ok, status } = await fetch(`${PICTURES}${name}.svg`, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!ok && status >= 500) return null;
        known.set(name, ok);
        return ok;
    } catch {
        return null;
    }
}

/** The texts without the emoji that can't be drawn. `complete` is false when one was left out that may be there later. */
export async function withDrawableEmoji<T extends Record<string, string>>(texts: T): Promise<{ texts: T; complete: boolean }> {
    const used = [...new Set(Object.values(texts).flatMap((text) => graphemesOf(text).filter(isEmoji)))];
    const found = new Map(await Promise.all(used.map(async (emoji) => [emoji, await hasPicture(emoji)] as const)));
    if ([...found.values()].every(Boolean)) return { texts, complete: true };
    const missing = (part: string) => found.has(part) && !found.get(part);
    return { texts: Object.fromEntries(Object.entries(texts).map(([key, text]) => [key, leaveOut(text, missing)])) as T, complete: ![...found.values()].includes(null) };
}
