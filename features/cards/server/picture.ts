import "server-only";
import type { Card } from "../lib/card";
import { drawCard, type DrawnCard } from "./draw";

/** How many finished pictures are kept in memory, a few hundred kilobytes each. */
const MAX_KEPT = 24;
const kept = new Map<string, Promise<DrawnCard>>();

/**
 * The picture for a card's address. The last few are kept: a service often asks for the same one more than once, right
 * after the step that made it. One that is not complete is drawn again the next time.
 */
export function cardPicture(code: string, card: Card, options: Parameters<typeof drawCard>[1] = {}): Promise<DrawnCard> {
    const before = kept.get(code);
    if (before) {
        // To the end of the line: the first in it is the first to go.
        kept.delete(code);
        kept.set(code, before);
        return before;
    }
    const drawing = drawCard(card, options);
    kept.set(code, drawing);
    drawing.then(({ complete }) => complete || kept.delete(code), () => kept.delete(code));
    if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value!);
    return drawing;
}
