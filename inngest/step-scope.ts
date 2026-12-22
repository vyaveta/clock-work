import type { StepTools } from "@/features/executions/types";

/**
 * Wraps Inngest's step tools for the workflow runner.
 *
 * A step that runs once per item in a loop needs an id of its own for every item, because Inngest
 * remembers a step by its id. Executors build their step ids from their node id ("gmail-send-<node>"),
 * so the runner gives each item's steps a prefix instead of changing every executor.
 */

/** Counts the durable steps a run has used. One Inngest run can use up to 1,000. */
export class StepMeter {
    total = 0;
    /** Of those, status messages for the editor. Not essential, so a loop leaves them out after its first item. */
    publishes = 0;
    /** Of those, steps spent waiting for something outside the run. A loop doesn't expect every item to wait. */
    waits = 0;
}

/** A step whose id holds this is one of the waiting ones: the job search waiting for its computer. */
export const WAIT_STEP = "wait-for-computer";

type ScopeOptions = {
    /** Put in front of every step id. */
    prefix?: string;
    /** Skip the live status messages for the editor: they cost two steps per node, per item. */
    quiet?: boolean;
    /** Counts every step started through these tools. Give it to the outermost wrapper only. */
    meter?: StepMeter;
};

type Tool = (...args: unknown[]) => unknown;

export function scopeStep(step: StepTools, { prefix = "", quiet = false, meter }: ScopeOptions = {}): StepTools {
    const wrap = (target: object, path: string[]): object => new Proxy(target, {
        get(object, property) {
            const value: unknown = Reflect.get(object, property);
            // Symbols are the SDK's own markers: they pass through untouched.
            if (typeof property === "symbol") return value;
            // step.fetch takes no id, so there is nothing to prefix. It still is a step, so it is counted.
            if (property === "fetch" && typeof value === "function") {
                return (...args: unknown[]) => {
                    // Not counted as waiting: it has no id.
                    if (meter) meter.total += 1;
                    return Reflect.apply(value as Tool, object, args);
                };
            }
            const name = [...path, property].join(".");

            if (typeof value === "function") {
                return (...args: unknown[]) => {
                    // Status messages are left out, but they resolve with their data like the real thing.
                    if (quiet && name === "realtime.publish") return Promise.resolve(args[2]);
                    const [id, ...rest] = args;
                    if (meter) {
                        meter.total += 1;
                        if (name === "realtime.publish") meter.publishes += 1;
                        if (typeof id === "string" && id.includes(WAIT_STEP)) meter.waits += 1;
                    }
                    const scoped = !prefix ? id
                        : typeof id === "string" ? `${prefix}${id}`
                            : id && typeof id === "object" && "id" in id && typeof id.id === "string" ? { ...id, id: `${prefix}${id.id}` }
                                : id;
                    return Reflect.apply(value as Tool, object, [scoped, ...rest]);
                };
            }
            // step.realtime and step.ai hold more tools.
            if (value && typeof value === "object") return wrap(value, [...path, property]);
            return value;
        },
    });
    return wrap(step, []) as StepTools;
}
