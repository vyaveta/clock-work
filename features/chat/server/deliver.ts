import { NonRetriableError } from "inngest";
import type { StepTools } from "@/features/executions/types";
import type { Attempt, Delivered } from "./send";

/** How many times a message is asked for, at most, each in a step of its own. */
const TRIES = 2;
/** A wait this short is sat through inside the step that posts, so it costs no step of its own. */
const SHORT_WAIT_SECONDS = 8;
/** A longer wait than this is not worth sitting through: the run stops and says what the service asked for. */
const LONGEST_WAIT_SECONDS = 120;

/** How the step waits. Tests replace it, so they need not sit through the wait. */
export const timing = { pause: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)) };

/**
 * Posts one message as a durable step. A chat service answers "slow down" when a loop posts many messages
 * quickly. That answer means the message was certainly not posted, so asking again cannot post it twice:
 *  - a short wait (up to 8 seconds, the usual case) is sat through inside the step and the message is
 *    asked for again, up to twice. It costs no extra step, which matters in a loop: a run has a limit on steps.
 *  - a longer one (up to 2 minutes) is a durable sleep, which costs nothing while it lasts, then another try.
 * Anything else the service says, and no answer at all, ends the step: that message may have been posted.
 *
 * `id` is the step's id; the later tries and waits get ids built from it, so every one is remembered on replays.
 */
export async function deliver<T = Delivered>(step: StepTools, id: string, attempt: () => Promise<Attempt<T>>): Promise<T> {
    for (let tries = 1; ; tries++) {
        // Inngest keeps what a step returns as JSON, so what comes back is the same shape, read from that.
        const result = await step.run(tries === 1 ? id : `${id}-try-${tries}`, async () => {
            let latest = await attempt();
            for (let again = 0; again < 2 && !latest.ok && latest.retryAfter <= SHORT_WAIT_SECONDS; again++) {
                await timing.pause(Math.ceil(latest.retryAfter * 1000));
                latest = await attempt();
            }
            return latest;
        }) as unknown as Attempt<T>;
        if (result.ok) return result.delivered;
        if (tries >= TRIES || result.retryAfter > LONGEST_WAIT_SECONDS) throw new NonRetriableError(result.message);
        await step.sleep(`${id}-wait-${tries}`, Math.ceil(result.retryAfter * 1000));
    }
}
