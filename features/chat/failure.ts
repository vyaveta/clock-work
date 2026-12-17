/** Why a chat service did not take a message, in words for the person who built the workflow. */
export type Failure = {
    message: string;
    /**
     * Set when the service said to slow down, or was briefly out of reach: the message was certainly not
     * posted, so trying again after this many seconds cannot post it twice.
     */
    retryAfter?: number;
};

export const clip = (text: string, max = 160) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** Said after an answer that leaves it unclear whether the message went out. */
export const MAYBE_POSTED = "The message may still have been posted: check the channel before running this again.";

/** The one line a step on the canvas shows: the first line of the message, cut short. */
export const preview = (text: string, max = 44) => {
    const line = text.trim().split(/\r?\n/)[0]?.replace(/\s+/g, " ") ?? "";
    return clip(line, max);
};
