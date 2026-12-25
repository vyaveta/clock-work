import "server-only";
import { after } from "next/server";

/**
 * Runs slow work (calling push services) once the response has been sent, so a click on Star or Follow
 * never waits for somebody else's phone. Inside a request Next keeps the function alive until the work is
 * done; anywhere else (a script, a test) there is no response to wait for, so it runs at once and the
 * returned promise is the work. Either way a failure is logged and goes no further.
 */
export function afterResponse(task: () => Promise<unknown>, label = "Notifications"): Promise<void> {
    const run = async () => {
        try {
            await task();
        } catch (error) {
            console.error(`${label}: background work failed`, error);
        }
    };
    try {
        after(run);
        return Promise.resolve();
    } catch {
        // Not inside a request.
        return run();
    }
}
