import { NextResponse } from "next/server";
import { webhooks } from "@polar-sh/sdk/2026-10";
import { handlePolarEvent } from "@/lib/billing";

/**
 * Where Polar (the payment service) tells Clock Work about payments and subscriptions: /api/webhooks/polar.
 * Add this address in Polar under Settings > Webhooks, with the events order.created, order.paid, order.updated,
 * order.refunded, refund.created, refund.updated and every subscription.* one, and put the secret Polar shows in the
 * environment as POLAR_WEBHOOK_SECRET. See documentation/BILLING.md.
 *
 * Nobody is signed in when Polar calls, so the signature is the only credential: a message without one that checks
 * out against the secret is refused before anything is read from it. A message is kept and the account's plan is read
 * from Polar again (lib/billing.ts), so a repeated or late message does no harm. If something fails here the answer is
 * an error, and Polar sends the message again.
 */

const MAX_BODY = 1_000_000;

const reply = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status });

export async function POST(request: Request) {
    const secret = process.env.POLAR_WEBHOOK_SECRET;
    if (!secret) {
        console.error("Polar called the webhook, but POLAR_WEBHOOK_SECRET is not set, so the message was refused.");
        return reply({ error: "The webhook secret is not set up." }, 503);
    }

    if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return reply({ error: "Too large." }, 413);
    const body = await request.text();
    if (body.length > MAX_BODY) return reply({ error: "Too large." }, 413);

    let event;
    try {
        event = await webhooks.validateEvent(body, Object.fromEntries(request.headers.entries()), secret);
    } catch (error) {
        if (error instanceof webhooks.PolarWebhookVerificationError) return reply({ error: "Invalid signature." }, 403);
        // A kind of message this version doesn't know: nothing to do, and no reason for Polar to send it again.
        if (error instanceof webhooks.PolarWebhookUnknownTypeError) return reply({ received: true, ignored: true }, 202);
        return reply({ error: "The message could not be read." }, 400);
    }

    try {
        const { account, kept } = await handlePolarEvent(event);
        return reply({ received: true, type: event.type, account: account !== null, kept });
    } catch (error) {
        console.error(`Could not handle the Polar message ${event.type}:`, error instanceof Error ? error.message : error);
        return reply({ error: "Could not handle the message." }, 500);
    }
}
