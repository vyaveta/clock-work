/** Why a report was not sent. The status tells "sign in first" (401) from "too many reports" (429) from a failure to try again. */
export class SendFeedbackError extends Error {
    constructor(message: string, readonly status: number) {
        super(message);
        this.name = "SendFeedbackError";
    }
}

/**
 * Posts one report to /api/feedback. A plain upload rather than tRPC, because a report can carry pictures, and so it
 * also works where no tRPC provider does (the error screens). Throws `SendFeedbackError` when the server refuses it
 * and lets a failure to reach the server (a `TypeError` from `fetch`) through.
 */
export async function sendFeedback(form: FormData): Promise<void> {
    const response = await fetch("/api/feedback", { method: "POST", body: form });
    if (response.ok) return;
    // The answer may be anything: our own `{ error }`, or a page from a proxy that is down.
    const body: unknown = await response.json().catch(() => null);
    const said = typeof body === "object" && body !== null && "error" in body ? body.error : undefined;
    throw new SendFeedbackError(typeof said === "string" && said.trim() ? said : "The report couldn't be sent. Try again.", response.status);
}
