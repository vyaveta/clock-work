import { MAYBE_POSTED, clip, type Failure } from "./failure";

/** Slack cuts a message off at 40,000 characters. */
export const SLACK_MAX_CHARS = 40_000;

/** Turns what an AI writes in Markdown into the formatting Slack understands. Code is left as it is. */
function convert(text: string) {
    return text
        // ![picture](https://…)  ->  <https://…>
        .replace(/!\[[^\]\n]*\]\((https?:\/\/[^\s)<>|]+)\)/g, "<$1>")
        // [words](https://…)  ->  <https://…|words>
        .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)<>|]+)\)/g, (_match, words: string, link: string) => `<${link}|${words.replace(/[|<>]/g, " ")}>`)
        // # Heading  ->  *Heading*   (before bold, so "## **Title**" does not end up with four asterisks)
        .replace(/^#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/gm, (_match, title: string) => `*${title.replace(/^(\*\*|__)(.+)\1$/, "$2")}*`)
        // **bold** and __bold__  ->  *bold*
        .replace(/\*\*([^*\n]+?)\*\*/g, "*$1*")
        .replace(/__([^_\n]+?)__/g, "*$1*")
        // ~~struck~~  ->  ~struck~
        .replace(/~~([^~\n]+?)~~/g, "~$1~")
        // - item, * item, + item  ->  • item
        .replace(/^([ \t]*)[-*+][ \t]+/gm, "$1• ");
}

export function markdownToSlack(text: string) {
    // Code spans and blocks sit at the odd positions of the split.
    return text.split(/(```[\s\S]*?```|`[^`\n]+`)/g).map((part, index) => (index % 2 ? part : convert(part))).join("");
}

/**
 * The text Slack gets. Unless pings are wanted, "<!channel>", "<!here>" and "<@U123>" are written so that
 * Slack shows them as plain text: a mention that came from a form or a feed must not notify anyone.
 */
export function toSlackText(text: string, { markdown, mentions }: { markdown: boolean; mentions: boolean }) {
    const converted = markdown ? markdownToSlack(text) : text;
    // After the conversion, which can itself write a link like <!channel|here> from "[here](!channel)".
    return mentions ? converted : converted.replace(/<(?=[!@])/g, "&lt;");
}

const REVOKED = "Slack does not know this webhook: it was revoked, or its app was removed. Create a new webhook and replace the credential.";

/** What Slack answers (as plain words) when it does not take a message. */
const REASONS: Record<string, string> = {
    no_service: REVOKED,
    invalid_token: REVOKED,
    channel_not_found: "The channel this webhook posts to was not found. It may have been deleted: create a new webhook for another channel.",
    channel_is_archived: "The channel this webhook posts to is archived.",
    action_prohibited: "Your Slack workspace does not let this app post there.",
    posting_to_general_channel_denied: "Slack does not let apps post to the #general channel of this workspace.",
    no_text: "Slack was given no text to post.",
    invalid_payload: "Slack could not read the message.",
    user_not_found: REVOKED,
    team_disabled: "This Slack workspace has turned the app off.",
};

/** What Slack said when it did not take a message, as one sentence. `retryHeader` is its Retry-After, in seconds. */
export function readSlackFailure(status: number, body: string, retryHeader: number | null): Failure {
    const reason = body.trim().toLowerCase();
    if (status === 429) {
        const wait = Math.max(1, retryHeader ?? 5);
        return { message: `Slack is limiting how fast this webhook can post. Try again in about ${Math.ceil(wait)} seconds.`, retryAfter: wait };
    }
    if (status === 502 || status === 503 || status === 504) return { message: `Slack is not answering right now (${status}).`, retryAfter: 5 };
    if (Object.hasOwn(REASONS, reason)) return { message: REASONS[reason] };
    if (status === 404 || status === 410) return { message: REVOKED };
    if (status >= 300 && status < 400) {
        return { message: "The webhook address sent Clock Work somewhere else, and it does not follow that. Replace the credential with a fresh webhook URL." };
    }
    // Slack's reasons are single words like "invalid_blocks"; anything longer is a web page.
    const said = /^[\w .:-]{1,60}$/.test(reason) ? `: ${clip(reason)}` : "";
    return { message: `Slack refused the message (${status}${said}).${status >= 500 ? ` ${MAYBE_POSTED}` : ""}` };
}
