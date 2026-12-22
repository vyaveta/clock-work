import { NonRetriableError } from "inngest";

/**
 * Ends the whole run: the runner follows no "On error" path for it, and a For each does not carry on
 * with its next item. For when nothing more may run, such as after a ban. Throw it outside
 * `step.run`, because an error from inside a step comes back from Inngest as a plain one.
 */
export class RunStoppedError extends NonRetriableError {}

/** The run was stopped from the app. It ends quietly: stopping it has already closed its history. */
export class RunCancelledError extends RunStoppedError {}
