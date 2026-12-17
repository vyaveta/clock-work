import "server-only";
import { TRPCError } from "@trpc/server";
import { decrypt } from "@/lib/encryption";
import { attemptDiscord, attemptSlack } from "./send";
import { WEBHOOK_SERVICES, parseWebhookUrl, type WebhookCredentialType } from "../webhooks";

const TEST_TEXT = "This is a test from Clock Work. Your webhook works: workflows can post in this channel.";

/**
 * Posts a short test message through a saved webhook, for the "Send a test message" button on a credential.
 * It takes the stored (encrypted) value and checks it like a step does, so a message goes out only to the
 * service's own address. Throws an error that says what is wrong, in words for the person pressing the button.
 */
export async function sendTestMessage(type: WebhookCredentialType, stored: string) {
    const service = WEBHOOK_SERVICES[type].name;

    let saved: string;
    try {
        saved = decrypt(stored);
    } catch {
        throw new TRPCError({ code: "BAD_REQUEST", message: `The saved ${service} webhook could not be read. Paste it again and save.` });
    }
    const parsed = parseWebhookUrl(type, saved);
    if (!parsed.ok) throw new TRPCError({ code: "BAD_REQUEST", message: parsed.message });

    try {
        // Nobody is pinged, and the webhook keeps its own name and picture.
        const result = type === "DISCORD_WEBHOOK"
            ? await attemptDiscord(parsed.url, { content: TEST_TEXT, mentions: false })
            : await attemptSlack(parsed.url, TEST_TEXT);
        if (!result.ok) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: result.message });
    } catch (error) {
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({ code: "BAD_GATEWAY", message: error instanceof Error ? error.message : `Could not reach ${service}.` });
    }
    return { service };
}
