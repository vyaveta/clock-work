import { clip, type Failure } from "./failure";

/** Said after an answer that leaves it unclear whether the message went out. */
export const MAYBE_SENT = "The message may still have been sent: check with the person before running this again.";

/**
 * WhatsApp's side of the Send on WhatsApp step, shared by the dialog, the credential form and the run:
 * how a phone number is written, the request for each kind of message, and what Meta's answers mean.
 * Written up in documentation/TELEGRAM_AND_WHATSAPP_NODES.md.
 *
 * Messages go through Meta's WhatsApp Cloud API, from the sender's own WhatsApp Business phone number.
 */

/** A text message holds up to 4,096 characters. */
export const WHATSAPP_TEXT_MAX = 4096;
/** A picture or document holds a caption of up to 1,024. */
export const WHATSAPP_CAPTION_MAX = 1024;
/** A template value is one short run of text. */
export const WHATSAPP_PARAM_MAX = 1024;
/** How many values a template can be given. */
export const WHATSAPP_MAX_PARAMS = 10;

export type WhatsAppKind = "text" | "template" | "image" | "document";
export const WHATSAPP_KINDS: WhatsAppKind[] = ["text", "template", "image", "document"];

/** The ID of a WhatsApp Business phone number: a long number, not the phone number itself. */
export const PHONE_NUMBER_ID_PATTERN = /^\d{5,20}$/;
/** A template's name: lowercase letters, numbers and underscores. */
export const TEMPLATE_NAME_PATTERN = /^[a-z0-9_]{1,512}$/;
/** A template's language: "en", "en_US", "pt_BR". */
export const LANGUAGE_PATTERN = /^[a-z]{2,3}(_[A-Z]{2})?$/;

/**
 * A phone number the way WhatsApp wants it: digits only, the country code first, no "+".
 * People write them with spaces, dashes and brackets, and sometimes "00" for "+": all of that is dropped.
 * A number that starts with 0 has no country code, which cannot be guessed, so it is refused.
 */
export function normalizePhone(text: string): string | null {
    const digits = text.trim().replace(/^\+/, "").replace(/[\s().-]/g, "").replace(/^00/, "");
    return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

/** Enough of a number to recognise it: "+91 98••• ••210". */
export const maskPhone = (phone: string) => (phone.length > 6 ? `+${phone.slice(0, 2)}${"•".repeat(Math.max(phone.length - 5, 1))}${phone.slice(-3)}` : "+•••");

/**
 * A template value as WhatsApp accepts it: one line, with no more than three spaces in a row. Line breaks,
 * tabs and long runs of spaces make Meta refuse the whole message.
 */
export const templateValue = (text: string) => text.replace(/[\r\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim();

export type WhatsAppMessage = {
    kind: WhatsAppKind;
    /** The recipient's number, digits only. */
    to: string;
    /** The text, or the caption of a picture or document. */
    text: string;
    /** Show the preview of a link in the text. */
    linkPreview: boolean;
    templateName: string;
    languageCode: string;
    templateValues: string[];
    mediaUrl: string;
    fileName: string;
};

/** The body of one call to the WhatsApp Cloud API. */
export function whatsappBody(message: WhatsAppMessage): Record<string, unknown> {
    const base = { messaging_product: "whatsapp", recipient_type: "individual", to: message.to };
    switch (message.kind) {
        case "text":
            return { ...base, type: "text", text: { preview_url: message.linkPreview, body: message.text } };
        case "template":
            return {
                ...base,
                type: "template",
                template: {
                    name: message.templateName,
                    language: { code: message.languageCode },
                    ...(message.templateValues.length
                        ? { components: [{ type: "body", parameters: message.templateValues.map((text) => ({ type: "text", text })) }] }
                        : {}),
                },
            };
        case "image":
            return { ...base, type: "image", image: { link: message.mediaUrl, ...(message.text ? { caption: message.text } : {}) } };
        case "document":
            return {
                ...base,
                type: "document",
                document: { link: message.mediaUrl, ...(message.fileName ? { filename: message.fileName } : {}), ...(message.text ? { caption: message.text } : {}) },
            };
    }
}

export type WhatsAppDelivered = {
    messageId: string | null;
    /** The number WhatsApp sent it to, as it knows it. */
    to: string | null;
    /** "accepted" when WhatsApp took it for sending. A delivery report comes later and is not waited for. */
    status: string | null;
};

/** From a successful answer: the message's id and where it went. */
export function readWhatsAppDelivered(body: string): WhatsAppDelivered {
    const empty: WhatsAppDelivered = { messageId: null, to: null, status: null };
    try {
        const reply = JSON.parse(body) as { messages?: { id?: unknown; message_status?: unknown }[]; contacts?: { wa_id?: unknown }[] } | null;
        const message = reply?.messages?.[0];
        const contact = reply?.contacts?.[0];
        return {
            messageId: typeof message?.id === "string" ? message.id : null,
            to: typeof contact?.wa_id === "string" ? contact.wa_id : null,
            status: typeof message?.message_status === "string" ? message.message_status : "accepted",
        };
    } catch {
        return empty;
    }
}

/* ---------- Failures ---------- */

export type WhatsAppFailure = Failure & {
    /** The access token itself is not accepted. */
    token?: boolean;
    /** The phone number ID is not one this token can use. */
    phoneNumber?: boolean;
};

type GraphError = { message?: unknown; code?: unknown; error_subcode?: unknown; error_data?: { details?: unknown }; error_user_msg?: unknown };

/** Codes where Meta says the message was not sent and a later try can work: it is limiting speed, or briefly unavailable. */
const TRY_AGAIN: Record<number, number> = { 130429: 10, 80007: 30, 4: 30, 131056: 10, 2: 5, 131016: 5, 133004: 5, 131000: 5 };

/** What Meta said when it did not take a message, as one sentence. `retryHeader` is its Retry-After, in seconds. */
export function readWhatsAppFailure(status: number, body: string, retryHeader: number | null): WhatsAppFailure {
    let error: GraphError = {};
    try {
        const parsed = JSON.parse(body) as { error?: GraphError } | null;
        if (parsed?.error && typeof parsed.error === "object") error = parsed.error;
    } catch {
        // Not JSON: the status says enough.
    }
    const code = typeof error.code === "number" ? error.code : undefined;
    const said = [error.error_user_msg, error.error_data?.details, error.message].find((text): text is string => typeof text === "string" && !!text) ?? "";
    const lower = said.toLowerCase();

    if (code !== undefined && Object.hasOwn(TRY_AGAIN, code)) {
        const wait = Math.max(1, retryHeader ?? TRY_AGAIN[code]);
        return {
            message: code === 2 || code === 131016 || code === 133004 || code === 131000
                ? `WhatsApp is briefly not available (${code}). Try again in a moment.`
                : `WhatsApp is limiting how fast messages can be sent. Try again in about ${Math.ceil(wait)} seconds.`,
            retryAfter: wait,
        };
    }
    if (code === 190 || code === 102 || status === 401) {
        return {
            message: "Meta does not accept this access token: it is wrong or it expired. A temporary token only lasts a few hours; make a permanent one with a system user. Replace the credential with a current token.",
            token: true,
        };
    }
    if (code === 10 || code === 3 || code === 200 || code === 299 || status === 403) {
        return { message: "This access token is not allowed to send WhatsApp messages. It needs the whatsapp_business_messaging permission, and access to this phone number's account." };
    }
    if (code === 100 && /does not exist|missing permissions|unsupported post request|cannot be loaded/.test(lower)) {
        return { message: "Meta cannot find this phone number ID, or the token has no access to it. Copy the Phone number ID from WhatsApp > API Setup.", phoneNumber: true };
    }

    switch (code) {
        case 131030:
            return { message: "This number is not on the allowed list. A test phone number can only message the numbers you add under WhatsApp > API Setup > \"To\" (up to 5, each confirmed with a code)." };
        case 131047:
            return { message: "More than 24 hours have passed since this person last wrote to you, so only a template message can be sent. Choose a template instead of text, a picture or a document." };
        case 131026:
            return { message: "WhatsApp could not deliver this message: the number may not be on WhatsApp, or the person has not accepted WhatsApp's latest terms." };
        case 131021:
            return { message: "The recipient is the same number the message is sent from." };
        case 131042:
            return { message: "Your WhatsApp Business account has a payment problem. Add a payment method in Meta Business Manager, then try again." };
        case 131045:
        case 133010:
            return { message: "This phone number is not registered for the WhatsApp Cloud API yet. Finish its registration in Meta's WhatsApp setup.", phoneNumber: true };
        case 131048:
            return { message: "Meta limited this number because too many of its messages were reported as spam or blocked." };
        case 131049:
            return { message: "WhatsApp chose not to deliver this message, to keep people from getting too many marketing messages. Try again later, or send a different kind of template." };
        case 131051:
            return { message: "WhatsApp does not support this kind of message." };
        case 131052:
        case 131053:
            return { message: "WhatsApp could not use the picture or document from the link. It has to be a public link straight to the file (a JPEG or PNG for pictures, up to 5 MB; documents up to 100 MB)." };
        case 368:
            return { message: "WhatsApp blocked this account from sending for a while because of its policies." };
        case 132000:
        case 132012:
        case 132018:
            return { message: `The template values do not match the template${said ? `: ${clip(said, 140)}` : ""}. Give one value for each {{1}}, {{2}} … in the template's text, on one line each.` };
        case 132001:
            return { message: "WhatsApp has no template with this name in this language. Copy the template's name and language exactly as they are in WhatsApp Manager (an approved template is needed)." };
        case 132005:
        case 132007:
            return { message: `WhatsApp refused the template text${said ? `: ${clip(said, 140)}` : ""}.` };
        case 132015:
        case 132016:
            return { message: "This template is paused or disabled in WhatsApp Manager, so it cannot be sent. Use another template, or fix this one." };
        case 135000:
        case 100:
            return { message: `WhatsApp did not accept the message${said ? `: ${clip(said)}` : "."}` };
    }

    // The gateway in front of Meta was out of reach: the message never got in. (Not 504: it may have been processed.)
    if (status === 502 || status === 503) return { message: `Meta is not answering right now (${status}).`, retryAfter: 5 };
    if (status >= 300 && status < 400) return { message: "Meta sent Clock Work somewhere else, and it does not follow that." };
    return { message: `Meta answered with an error${code !== undefined ? ` (${code})` : ` (HTTP ${status})`}${said ? `: ${clip(said)}` : ""}.${status >= 500 ? ` ${MAYBE_SENT}` : ""}` };
}
