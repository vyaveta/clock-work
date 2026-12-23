import { NonRetriableError } from "inngest";
import { CardError, LAYOUT_LABELS, SHAPES, cardAlt, prepareCard, type Card, type CardField } from "@/features/cards/lib/card";
import { themeOf } from "@/features/cards/lib/themes";
import { CardLinkError, cardLink } from "@/features/cards/server/link";
import { CardFetchError } from "@/features/cards/server/fonts";
import { CardPhotoError } from "@/features/cards/server/photo";
import { cardPicture } from "@/features/cards/server/picture";
import { SINGLE_VARIABLE, lookup, toText } from "@/features/executions/components/if-else/evaluate";
import { render } from "@/features/executions/components/modify/apply";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import type { NodeExecutor, WorkflowContext } from "@/features/executions/types";
import { isPublicUrl } from "@/features/files/lib/app-url";
import { imageCardProblem, toCard, toImageCardData, type ImageCardData } from "./config";

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** One item of a list as a line: text as it is, and of a row or a feed's article what it is called. */
function itemText(item: unknown) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return toText(item);
    const { title, name, text } = item as Record<string, unknown>;
    return toText(title ?? name ?? text ?? item);
}

/** A field's text with its variables filled in. A list of items becomes one line for each. */
function fill(template: string, field: CardField | "photo", context: WorkflowContext) {
    const single = field === "text" ? SINGLE_VARIABLE.exec(template) : null;
    const value = single ? lookup(single[1], context) : undefined;
    return Array.isArray(value) ? value.map((item) => itemText(item).replace(/\s*\n\s*/g, " ")).join("\n") : render(template, context);
}

/**
 * Image card: draws text as a picture that is ready to post, and gives later steps its web address. Nothing is stored
 * and no service is asked: the address holds the card itself (see features/cards/server/link.ts). It is drawn once
 * here, so a picture that can't be used fails this step and not the post after it. See documentation/IMAGE_CARD_NODE.md.
 */
export const imageCardExecutor: NodeExecutor<Partial<ImageCardData>> = ({ data, nodeId, context, step, report }) =>
    withNodeStatus(step, nodeId, "Could not make the image card", async () => {
        const config = toImageCardData(data);
        const problem = imageCardProblem(config);
        if (problem) throw new NonRetriableError(`Image card: ${problem.message}`);

        let filled: Card;
        try {
            filled = toCard(config, (template, field) => fill(template, field, context));
        } catch {
            throw new NonRetriableError("Image card: a variable in the card can't be read. Check that every {{ has its }}.");
        }
        const input = {
            card: LAYOUT_LABELS[config.layout],
            look: config.layout === "photo" ? undefined : config.ownColors ? "Own colours" : themeOf(config.theme).label,
            shape: `${SHAPES[config.shape].label} (${SHAPES[config.shape].ratio})`,
            words: clip(filled.title, 300) || undefined,
            photo: filled.photo ? clip(filled.photo, 300) : undefined,
        };
        // Recorded first, so a card that can't be made still shows what it was asked to say.
        report?.({ input });

        const { shortened, ...made } = await step.run(`image-card-${nodeId}`, async () => {
            try {
                const { card, shortened } = prepareCard(filled);
                const { code, name, url } = cardLink(card);
                const { jpeg, width, height } = await cardPicture(code, card);
                return { url, alt: cardAlt(card), name, width, height, mimeType: "image/jpeg", sizeBytes: jpeg.byteLength, public: isPublicUrl(url), shortened };
            } catch (error) {
                if (error instanceof CardError || error instanceof CardLinkError) throw new NonRetriableError(`Image card: ${error.message}`, { cause: error });
                if (error instanceof CardFetchError) throw new Error(`Image card: ${error.message}`, { cause: error });
                if (!(error instanceof CardPhotoError)) throw error;
                // A site that was busy or slow may give the picture on the retry; a missing one will not come back.
                const message = `Image card: the picture can't be used. ${error.message}`;
                throw error.transient ? new Error(message, { cause: error }) : new NonRetriableError(message, { cause: error });
            }
        });

        report?.({ input: { ...input, size: `${made.width} × ${made.height}`, shortened: shortened.length ? shortened : undefined } });
        return { ...context, [config.variableName]: made };
    });
