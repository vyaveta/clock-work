/** How much of the text to review is repeated in the email. The page has all of it. */
const PREVIEW_CHARS = 1_500

/** The email that carries the link to approve or reject a request. Plain text, like the Gmail step's. */
export function approvalEmail({ workflow, title, details, content, link, waits, from }: {
    workflow: string
    title: string
    details: string
    content: string
    link: string
    /** How long the request waits, e.g. "3 days". */
    waits: string
    /** Set when someone other than the owner is asked. */
    from?: string
}) {
    const preview = content.length > PREVIEW_CHARS
        ? `${content.slice(0, PREVIEW_CHARS)}…\n(The whole text is on the approval page.)`
        : content
    return {
        subject: `Approval needed: ${title}`,
        body: [
            from ? `${from} is asking you to check a step of the workflow "${workflow}".` : `Your workflow "${workflow}" is waiting for your approval.`,
            "",
            title,
            ...(details ? ["", details] : []),
            ...(preview ? ["", "Text to review:", preview] : []),
            "",
            `Approve or reject it here, within ${waits}:`,
            link,
            "",
            "Without an answer in time, the workflow treats it as not approved.",
            "Anyone with this link can answer, so don't forward this email.",
        ].join("\n"),
    }
}
