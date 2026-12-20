import { clip, type Failure } from "./failure";

/**
 * The text-message (SMS) side of the Send SMS step, shared by the dialog, the credential form and the run:
 * how a phone number is written, how many parts a text is billed as, the request to Twilio, and what its
 * answers mean. Written up in documentation/SMS_NODE.md.
 *
 * Texts go through Twilio, from the sender's own Twilio account, so Twilio bills that account and Clock Work adds nothing.
 */

/** Said after an answer that leaves it unclear whether the text went out. */
export const SMS_MAYBE_SENT = "The text may still have been sent: check Twilio's message log (Monitor > Logs > Messaging in the Twilio Console) before running this again.";

/** Twilio takes a text of up to 1,600 characters, and sends a long one as several parts. */
export const SMS_TEXT_MAX = 1600;
/** From this many parts, the dialog says what the text costs. */
export const SMS_MANY_PARTS = 4;
/** What the "Add opt-out line" setting puts at the end of every text. */
export const OPT_OUT_LINE = "Reply STOP to opt out.";

/** Twilio's IDs: an account, and a Messaging Service (a pool of senders). */
export const TWILIO_ACCOUNT_SID_PATTERN = /^AC[0-9a-fA-F]{32}$/;
export const MESSAGING_SERVICE_SID_PATTERN = /^MG[0-9a-fA-F]{32}$/;
/** What Twilio calls a text it made: SM for a text, MM for a picture message. */
export const MESSAGE_SID_PATTERN = /^(SM|MM)[0-9a-fA-F]{32}$/;
/** Auth Tokens have been 32 hex characters for years. Only a warning when one is not: formats change. */
export const TWILIO_AUTH_TOKEN_PATTERN = /^[0-9a-f]{32}$/i;

/** Enough of an Auth Token to recognise it: its last four characters. A token is short, so no more than that. */
export const maskTwilioToken = (token: string) => (token.length >= 16 ? `…${token.slice(-4)}` : "…");

/* ---------- Who the texts come from ---------- */

export type SmsSender =
    /** One of the account's own numbers, in international form: +14155552671. */
    | { kind: "number"; value: string }
    /** A Messaging Service: Twilio picks the sender from its pool. Starts with MG. */
    | { kind: "service"; value: string }
    /** A name instead of a number ("ACME"), where the country allows one. */
    | { kind: "alpha"; value: string };

export type ParsedSender = { ok: true; sender: SmsSender } | { ok: false; message: string };

/** A name of up to 11 characters with at least one letter. */
const ALPHA_SENDER = /^(?=.*[A-Za-z])[A-Za-z0-9 ._-]{1,11}$/;
const NUMBER_SENDER = /^\+[1-9]\d{7,14}$/;

/** What was typed under "Send from", as one of the three kinds of sender, or what is wrong with it. */
export function parseSender(text: string): ParsedSender {
    const typed = text.trim();
    if (!typed) return { ok: false, message: "Enter the number, Messaging Service ID or sender name the texts come from" };
    if (MESSAGING_SERVICE_SID_PATTERN.test(typed)) return { ok: true, sender: { kind: "service", value: typed } };
    const number = typed.replace(/[\s().-]/g, "");
    if (NUMBER_SENDER.test(number)) return { ok: true, sender: { kind: "number", value: number } };
    if (/^\+?[\d\s().-]+$/.test(typed)) {
        return { ok: false, message: "A phone number needs its country code and a +, like +14155552671. Copy it from Phone Numbers in the Twilio Console." };
    }
    // Too long for a sender name, and made of what an ID is made of: someone tried to paste a Messaging Service ID.
    if (typed.length > 11 && /^MG[0-9a-f]+$/i.test(typed)) {
        return { ok: false, message: "A Messaging Service ID is MG followed by 32 letters and numbers. Copy it from Messaging > Services in the Twilio Console." };
    }
    if (ALPHA_SENDER.test(typed)) return { ok: true, sender: { kind: "alpha", value: typed } };
    return { ok: false, message: "Use a phone number like +14155552671, a Messaging Service ID that starts with MG, or a sender name of up to 11 letters and numbers." };
}

/** How a sender is shown in a list: a Messaging Service ID is long, so only its end is. */
export const shortSender = (sender: string) => (MESSAGING_SERVICE_SID_PATTERN.test(sender) ? `Messaging Service …${sender.slice(-4)}` : sender);

/* ---------- Who the texts go to ---------- */

/** "+91", "91" or "0091" as the digits of a country code, or null. */
export function parseCountryCode(text: string): string | null {
    const digits = text.trim().replace(/^\+/, "").replace(/^00/, "").replace(/\s/g, "");
    return /^[1-9]\d{0,2}$/.test(digits) ? digits : null;
}

/**
 * How many digits a number has after its country code, for countries where that never changes. It only tells
 * "919876543210" (country code already there) from "9876543210": where it does not say, a number without a
 * + is taken to be a local one.
 */
const NATIONAL_LENGTH: Record<string, number> = {
    "1": 10, "7": 10, "20": 10, "27": 9, "31": 9, "33": 9, "34": 9, "44": 10, "52": 10, "61": 9, "63": 10, "65": 8, "81": 10, "86": 11,
    "90": 10, "91": 10, "92": 10, "94": 9, "234": 10, "254": 9, "880": 10, "966": 9, "971": 9, "977": 10,
};

/**
 * A phone number as Twilio wants it: international form, a + and digits only. People write numbers with spaces,
 * dashes and brackets, and sometimes 00 for +, and all of that is accepted. A number with no + or 00 is a local
 * one, and gets `countryCode` in front, after the 0 that local numbers start with in most countries. Returns
 * null when the result cannot be a phone number.
 */
export function normalizeSmsNumber(text: string, countryCode?: string | null): string | null {
    // "+44 (0)20 7946 0958": the (0) is for people calling from inside the country.
    const cleaned = text.trim().replace(/\(\s*0\s*\)/g, "").replace(/[\s\u00a0().\-\u2013\u2014/]/g, "");
    let international: string;
    if (cleaned.startsWith("+")) {
        international = cleaned;
    } else if (cleaned.startsWith("00")) {
        international = `+${cleaned.slice(2)}`;
    } else {
        const code = countryCode ? parseCountryCode(countryCode) : null;
        if (!code || !/^\d+$/.test(cleaned)) return null;
        // Already written with its country code, only without the +.
        if (cleaned.startsWith(code) && cleaned.length - code.length === NATIONAL_LENGTH[code]) {
            international = `+${cleaned}`;
        } else {
            // Italy is the one place where the 0 stays.
            const local = code !== "39" && cleaned.startsWith("0") ? cleaned.slice(1) : cleaned;
            international = `+${code}${local}`;
        }
    }
    return NUMBER_SENDER.test(international) ? international : null;
}

/* ---------- How many parts a text is ---------- */

// The GSM 03.38 alphabet: 127 characters that take one place each, and nine that take two.
const GSM_BASIC = new Set([..."@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"]);
const GSM_EXTENDED = new Set([..."^{}\\[~]|€\f"]);

export type SmsLength = {
    /** "GSM-7" fits 160 characters in a part; anything outside it makes the text "Unicode", which fits 70. */
    encoding: "GSM-7" | "Unicode";
    characters: number;
    /** How many parts it is sent as, and billed as. 0 for no text. */
    parts: number;
    /** How many characters one part holds when the text takes more than one part. */
    perPart: number;
};

/** How many parts a greedy fill makes, where a character that takes two places is never split between parts. */
function fill(sizes: number[], limit: number): number {
    let parts = 0;
    let used = limit;
    for (const size of sizes) {
        if (used + size > limit) {
            parts += 1;
            used = 0;
        }
        used += size;
    }
    return parts;
}

/**
 * How a text is sent: in one part of up to 160 characters (70 when it has a character outside the GSM alphabet,
 * like a curly quote, an accented á or an emoji), or in several parts of 153 (67), each billed on its own.
 */
export function smsLength(text: string): SmsLength {
    const characters = [...text];
    const gsm = characters.every((character) => GSM_BASIC.has(character) || GSM_EXTENDED.has(character));
    const sizes = characters.map((character) => (gsm ? (GSM_EXTENDED.has(character) ? 2 : 1) : (character.codePointAt(0)! > 0xffff ? 2 : 1)));
    const places = sizes.reduce((total, size) => total + size, 0);
    const [single, multi] = gsm ? [160, 153] : [70, 67];
    return {
        encoding: gsm ? "GSM-7" : "Unicode",
        characters: characters.length,
        parts: places === 0 ? 0 : places <= single ? 1 : fill(sizes, multi),
        perPart: multi,
    };
}

/** The characters that make a text Unicode, each once, in the order they appear. */
export function nonGsmCharacters(text: string): string[] {
    const found: string[] = [];
    for (const character of text) {
        if (!GSM_BASIC.has(character) && !GSM_EXTENDED.has(character) && !found.includes(character)) found.push(character);
    }
    return found;
}

/** A character said in words where it cannot be seen: "a tab", "a non-breaking space". Everything else is itself. */
export function nameCharacter(character: string): string {
    if (character === "\t") return "a tab";
    if (character === "\u00a0") return "a non-breaking space";
    if (character === "\u200b" || character === "\ufeff") return "an invisible character";
    if (/\s/.test(character)) return "a space of another kind";
    return character;
}

/** The part of a text that is written out, without {{variables}}, which only get a value when it runs. */
export const withoutVariables = (text: string) => text.replace(/\{\{[^}]*\}\}/g, "");

/** A text with the opt-out line on its own last line, when that is switched on. */
export const addOptOut = (text: string, on: boolean) => (on ? `${text}\n${OPT_OUT_LINE}` : text);

/* ---------- The request to Twilio ---------- */

/** The form body of one call to Twilio's Messages API: who it goes to, who from, and what it says. */
export function smsForm(message: { to: string; sender: SmsSender; text: string }): string {
    const form = new URLSearchParams();
    form.set("To", message.to);
    form.set(message.sender.kind === "service" ? "MessagingServiceSid" : "From", message.sender.value);
    form.set("Body", message.text);
    return form.toString();
}

export type SmsDelivered = {
    /** Twilio's ID of the text. */
    sid: string | null;
    /** "queued" when Twilio took it for sending. A delivery report comes later and is not waited for. */
    status: string | null;
    to: string | null;
    /** Empty for a Messaging Service until it has picked a sender. */
    from: string | null;
    /** The parts Twilio counted. */
    segments: number | null;
};

/** From a successful answer: the text's ID and what Twilio did with it. */
export function readSmsDelivered(body: string): SmsDelivered {
    const empty: SmsDelivered = { sid: null, status: null, to: null, from: null, segments: null };
    try {
        const reply = JSON.parse(body) as Record<string, unknown> | null;
        if (!reply || typeof reply !== "object") return empty;
        const segments = Number(reply.num_segments);
        return {
            sid: typeof reply.sid === "string" && MESSAGE_SID_PATTERN.test(reply.sid) ? reply.sid : null,
            status: typeof reply.status === "string" ? reply.status : null,
            to: typeof reply.to === "string" ? reply.to : null,
            from: typeof reply.from === "string" ? reply.from : null,
            segments: Number.isInteger(segments) && segments > 0 ? segments : null,
        };
    } catch {
        return empty;
    }
}

/* ---------- Failures ---------- */

export type TwilioFailure = Failure & {
    /** The Account SID and Auth Token pair is not accepted. */
    credentials?: boolean;
    /** The sender is not one this account can send from. */
    sender?: boolean;
};

/** Codes where Twilio says the text was not taken and a later try can work: it is limiting speed, or the sender's queue is full. */
const TRY_AGAIN: Record<number, number> = { 20429: 5, 21611: 10 };

/** What Twilio said when it did not take a text, as one sentence. `retryHeader` is its Retry-After, in seconds. */
export function readTwilioFailure(status: number, body: string, retryHeader: number | null): TwilioFailure {
    let code: number | undefined;
    let said = "";
    try {
        const parsed = JSON.parse(body) as { code?: unknown; message?: unknown } | null;
        const raw = parsed?.code;
        const number = typeof raw === "number" ? raw : typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : undefined;
        code = number !== undefined && Number.isInteger(number) ? number : undefined;
        said = typeof parsed?.message === "string" ? parsed.message : "";
    } catch {
        // Not JSON: the status says enough.
    }

    if ((code !== undefined && Object.hasOwn(TRY_AGAIN, code)) || status === 429) {
        const wait = Math.max(1, retryHeader ?? (code !== undefined ? TRY_AGAIN[code] : undefined) ?? 5);
        return {
            message: code === 21611
                ? `This sender has too many texts waiting to go out. Try again in about ${Math.ceil(wait)} seconds.`
                : `Twilio is limiting how fast texts can be sent. Try again in about ${Math.ceil(wait)} seconds.`,
            retryAfter: wait,
        };
    }
    if (code === 20003 || status === 401) {
        return {
            message: "Twilio does not accept this Account SID and Auth Token. Check both under Credentials: an Auth Token that was changed in the Twilio Console stops working.",
            credentials: true,
        };
    }
    switch (code) {
        case 10001:
            return { message: "This Twilio account is not active: it is suspended or closed. Check the Twilio Console." };
        case 21211:
            return { message: "Twilio says that is not a valid phone number. Write it with its country code, like +91 98765 43210." };
        case 21212:
            return { message: "Twilio does not accept the sender saved in this credential. Use a phone number from your Twilio account (with its country code), a Messaging Service ID that starts with MG, or a sender name where your country allows one.", sender: true };
        case 21266:
            return { message: "The text is going to the same number it is sent from." };
        case 21408:
            return { message: "Your Twilio account is not allowed to send texts to that country. Switch the country on under Messaging > Settings > Geo permissions in the Twilio Console." };
        case 21602:
            return { message: "The text is empty. Write the text, or insert a variable that holds it." };
        case 21606:
            return { message: "Twilio says this sender cannot send this text: it is not a text-capable number of this account, or it cannot send to that country. Check it under Phone Numbers in the Twilio Console.", sender: true };
        case 21608:
            return { message: "This is a Twilio trial account, and a trial account can only text numbers you have verified. Verify the number under Phone Numbers > Verified Caller IDs in the Twilio Console, or upgrade the account." };
        case 21610:
            return { message: "That person replied STOP to this sender, so Twilio will not send them texts until they reply START." };
        case 21612:
            return { message: "Twilio cannot send from this sender to that number: the sender cannot reach that country or carrier." };
        case 21614:
            return { message: "That is not a mobile number, or it cannot receive texts (a landline, for example)." };
        case 21617:
            return { message: `The text is longer than the ${SMS_TEXT_MAX.toLocaleString()} characters Twilio allows.` };
    }

    if (status === 403) return { message: `Twilio would not let this Account SID and Auth Token do that${said ? `: ${clip(said)}` : ""}.` };
    if (status >= 300 && status < 400) return { message: "Twilio sent Clock Work somewhere else, and it does not follow that." };
    return { message: `Twilio did not send the text${code !== undefined ? ` (${code})` : ` (HTTP ${status})`}${said ? `: ${clip(said)}` : ""}.${status >= 500 ? ` ${SMS_MAYBE_SENT}` : ""}` };
}
