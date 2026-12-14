/**
 * Webhook trigger, shared by the editor (dialog, variable lists) and the server.
 * How it works is written up in documentation/LOOP_AND_WEBHOOK_NODES.md.
 */

/** Where the run's data holds what the call sent: {{webhook.body}}, {{webhook.query.email}}, … */
export const WEBHOOK_VARIABLE = "webhook"

/** Every field of `webhook`, with what it holds. The dialog and the variable lists show these. */
export const WEBHOOK_FIELDS: [path: string, description: string][] = [
    ["body", "What was sent. JSON arrives as fields you can use, like {{webhook.body.email}}; a list arrives as a list"],
    ["query", "Parameters added to the URL: ?email=a@b.com gives {{webhook.query.email}}"],
    ["method", "How the URL was called: GET, POST, PUT, PATCH or DELETE"],
    ["headers", "The headers the caller sent, except cookies and authorization"],
    ["receivedAt", "When the call arrived"],
]

/** Where the URL lives under the app's address. The rest of the URL is the node's id and its signature. */
export const WEBHOOK_PATH = "/api/webhooks/incoming"

/** The most a call's body may hold. A run starts from an Inngest event, which can carry 256 KB, and the body gets most of it. */
export const MAX_BODY_BYTES = 200_000
export const MAX_BODY_KB = Math.round(MAX_BODY_BYTES / 1000)
/** Calls per minute one trigger accepts. */
export const CALLS_PER_MINUTE = 60
