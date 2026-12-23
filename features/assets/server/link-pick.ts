import "server-only";
import { randomInt } from "node:crypto";
import { linkName, type OwnLink } from "../lib/links";
import type { LinkFile, PickKind } from "../types";
import { LinkError, inspectLink, instagramReason, wrongKind } from "./link-check";
import type { LinkUses } from "./link-uses";

/**
 * Picks one of the links to files in a person's own storage for a workflow. Written up in
 * documentation/ASSETS_AND_APIFY_NODES.md.
 *
 * 1. One link is that link every time. A list with only one in it is still a list.
 * 2. A list: the next one, in the order they are written, that this step has not used yet, or any at random.
 * 3. The file is looked at before the link is used up. One that is broken, or not what the step picks, is passed over
 *    and stays unused, so it comes up again once it works; the history says which and why.
 */

export type LinkPickOptions = {
    mode: "next" | "random";
    kind: PickKind;
    /** When every link has been used: begin again with the one used longest ago, instead of stopping. */
    startOver: boolean;
    /** Only files Instagram takes as they are. Does not apply to `always`. */
    instagramOnly: boolean;
    /** There is one link and no list: it is taken every time, and not counted. */
    always?: boolean;
};

export type PickedLink = OwnLink & {
    file: LinkFile;
    /** Links this step has not used yet, after this one. Null when that isn't counted: at random, or when there is no list. */
    remaining: number | null;
    total: number;
    restarted: boolean;
    /** How often this step has used it. Null when that isn't counted. */
    timesUsed: number | null;
    skipped: { name: string; reason: string }[];
};

/** Files looked at in one run at most, and for how long: a list of dead links must not hold a run up. */
export const MAX_CHECKS = 40;
const TIME_LIMIT_MS = 25_000;
/** Once the first can't be used, this many are looked at together. */
const AT_ONCE = 5;

export type PickTools = {
    uses: LinkUses;
    inspect?: (url: string) => Promise<LinkFile>;
    /** A whole number from 0 up to, not including, `limit`. */
    random?: (limit: number) => number;
    now?: () => number;
};

function shuffled<T>(items: T[], random: (limit: number) => number) {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index--) {
        const other = random(index + 1);
        [result[index], result[other]] = [result[other], result[index]];
    }
    return result;
}

const allUsed = (total: number) => new LinkError(
    `${total === 1 ? "The one link in the list has" : `All ${total} links have`} been used. Add more, press “Mark all as not used” in this step's settings, or switch on “Start over” there.`,
);

export async function pickLink(links: OwnLink[], options: LinkPickOptions, tools: PickTools): Promise<PickedLink> {
    const { uses, inspect = inspectLink, random = (limit) => randomInt(limit), now = Date.now } = tools;
    const total = links.length;
    if (!total) throw new LinkError("There is no link to use.");

    if (options.always) {
        const file = await inspect(links[0].url);
        const wrong = wrongKind(file, options.kind);
        if (wrong) throw new LinkError(`${file.name} can't be used. ${wrong}`);
        return { ...links[0], file, remaining: null, total, restarted: false, timesUsed: null, skipped: [] };
    }

    const urls = links.map((link) => link.url);
    let order: { link: OwnLink; seen?: { count: number; lastUsedAt: Date } }[];
    if (options.mode === "random") {
        order = shuffled(links, random).map((link) => ({ link }));
    } else {
        const seen = await uses.read(urls);
        const unused = links.filter((link) => !seen.has(link.url)).map((link) => ({ link }));
        // The one used longest ago comes round first. Used at the same moment: the one used fewer times. After that, in the order they are written.
        const used = links.flatMap((link) => {
            const use = seen.get(link.url);
            return use ? [{ link, seen: use }] : [];
        }).sort((a, b) => a.seen.lastUsedAt.getTime() - b.seen.lastUsedAt.getTime() || a.seen.count - b.seen.count);
        if (!unused.length && !options.startOver) throw allUsed(total);
        order = [...unused, ...(options.startOver ? used : [])];
    }

    const skipped: PickedLink["skipped"] = [];
    let transient = false;
    let forInstagram = false;
    const startedAt = now();
    let checked = 0;
    while (checked < Math.min(order.length, MAX_CHECKS) && now() - startedAt <= TIME_LIMIT_MS) {
        // Nearly always the first one is fine, so only that one is asked for. The order is kept all the same.
        const batch = order.slice(checked, checked + (checked ? Math.min(AT_ONCE, MAX_CHECKS - checked) : 1));
        checked += batch.length;
        const looked = await Promise.all(batch.map(({ link }) => inspect(link.url).catch((error: unknown) => {
            if (error instanceof LinkError) return error;
            throw error;
        })));
        for (const [index, { link, seen }] of batch.entries()) {
            const file = looked[index];
            if (file instanceof LinkError) {
                transient ||= file.transient;
                skipped.push({ name: linkName(link.url), reason: file.message });
                continue;
            }
            const wrong = wrongKind(file, options.kind);
            const refused = wrong ? null : options.instagramOnly ? instagramReason(file) : null;
            if (wrong || refused) {
                forInstagram ||= Boolean(refused);
                skipped.push({ name: file.name, reason: (wrong ?? refused)! });
                continue;
            }

            if (options.mode === "random") return { ...link, file, remaining: null, total, restarted: false, timesUsed: null, skipped };
            // Used up only now that it is known to work. Another run may have taken it in the meantime: then on to the next.
            const timesUsed = seen ? await uses.claimAgain(link.url, seen) : await uses.claim(link.url) ? 1 : null;
            if (timesUsed === null) continue;
            return { ...link, file, remaining: total - (await uses.read(urls)).size, total, restarted: Boolean(seen), timesUsed, skipped };
        }
    }

    if (!skipped.length) throw allUsed(total);
    const shown = skipped.slice(0, 3).map(({ name, reason }) => `${name}: ${reason}`).join(" ");
    const more = skipped.length > 3 ? ` And ${skipped.length - 3} more.` : "";
    const untried = order.length - checked;
    const none = order.length === 1 ? "The one link that is left can't be used" : `None of the ${order.length} ${order.length === total ? "links" : "links that are left"} could be used`;
    throw new LinkError(
        `${none}${untried > 0 ? ` (the first ${checked} were tried)` : ""}. ${shown}${more}`
        + (forInstagram ? " If it isn't for Instagram, or an Image card step makes it fit first, switch off “Only assets Instagram accepts” in this step." : ""),
        transient,
    );
}
