/**
 * Discord and Slack webhook addresses, shared by the credential form, the credential router and the steps.
 *
 * A webhook URL is a secret: anyone who has it can post to the channel, so it is saved encrypted like an
 * API key. Only addresses on the two services' own hosts are accepted, so a credential can never make this
 * server send a request to some other machine.
 */

export const WEBHOOK_SERVICES = {
    DISCORD_WEBHOOK: { name: "Discord", start: "https://discord.com/api/webhooks/" },
    SLACK_WEBHOOK: { name: "Slack", start: "https://hooks.slack.com/services/" },
} as const;

export type WebhookCredentialType = keyof typeof WEBHOOK_SERVICES;

export const isWebhookType = (type: string): type is WebhookCredentialType => Object.hasOwn(WEBHOOK_SERVICES, type);

const DISCORD_HOSTS = new Set(["discord.com", "discordapp.com", "ptb.discord.com", "canary.discord.com"]);
// .../api/webhooks/<id>/<token>, optionally with an API version in front.
const DISCORD_PATH = /^\/api(?:\/v\d+)?\/webhooks\/(\d{15,25})\/([\w-]{20,120})\/?$/;
// .../services/T<workspace>/B<app>/<secret>
const SLACK_PATH = /^\/services\/(T[A-Z0-9]{6,}\/B[A-Z0-9]{6,}\/[A-Za-z0-9]{16,})\/?$/;

/** The plain address of a webhook of this kind, or null when the text is not one. Drops any query or fragment. */
function plainAddress(type: WebhookCredentialType, text: string): string | null {
    let url: URL;
    try {
        url = new URL(text);
    } catch {
        return null;
    }
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    if (type === "DISCORD_WEBHOOK") {
        const match = DISCORD_HOSTS.has(host) ? DISCORD_PATH.exec(url.pathname) : null;
        return match ? `https://discord.com/api/webhooks/${match[1]}/${match[2]}` : null;
    }
    const match = host === "hooks.slack.com" ? SLACK_PATH.exec(url.pathname) : null;
    return match ? `https://hooks.slack.com/services/${match[1]}` : null;
}

export type ParsedWebhook = { ok: true; url: string } | { ok: false; message: string };

/** Checks a pasted webhook address, and tidies it: Discord's other hosts and API versions become the usual form. */
export function parseWebhookUrl(type: WebhookCredentialType, pasted: string): ParsedWebhook {
    const text = pasted.trim();
    if (!text) return { ok: false, message: "Paste the webhook URL" };
    if (/\s/.test(text)) return { ok: false, message: "Remove the spaces: paste just the URL" };
    const url = plainAddress(type, text);
    if (url) return { ok: true, url };

    const other: WebhookCredentialType = type === "DISCORD_WEBHOOK" ? "SLACK_WEBHOOK" : "DISCORD_WEBHOOK";
    if (plainAddress(other, text)) {
        return { ok: false, message: `That is a ${WEBHOOK_SERVICES[other].name} webhook, not a ${WEBHOOK_SERVICES[type].name} one.` };
    }
    const { name, start } = WEBHOOK_SERVICES[type];
    return { ok: false, message: `That is not a ${name} webhook URL. It starts with ${start} and has to be copied whole.` };
}

/** Enough of a webhook to recognise it, never enough to use it: "discord.com/…/…x9Zq". */
export function maskWebhook(url: string) {
    try {
        const { hostname, pathname } = new URL(url);
        const secret = pathname.split("/").filter(Boolean).at(-1) ?? "";
        return secret.length >= 8 ? `${hostname}/…/…${secret.slice(-4)}` : `${hostname}/…`;
    } catch {
        return "…";
    }
}
