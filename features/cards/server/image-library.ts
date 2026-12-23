import "server-only";
import { CardError } from "../lib/card";

const load = async () => (await import("sharp")).default;

/**
 * sharp, which makes a card's JPEG. It is loaded when a card is drawn, never with a file: its engine is made for one
 * system each (Windows, Linux…), and every workflow starts from the route that this code is part of. So on a server
 * without the right engine only cards fail, and not every workflow.
 */
export async function loadSharp(from = load) {
    try {
        return await from();
    } catch (error) {
        // The reason names this server's folders, so it stays in the log.
        console.error("Image cards can't be drawn: sharp did not load.", error);
        throw new CardError("This server can't make pictures: its image library (sharp) did not load. Run npm ci on the server itself, so it gets the one for its system.");
    }
}
