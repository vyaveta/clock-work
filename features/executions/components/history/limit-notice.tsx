import { GaugeIcon } from "lucide-react"
import { limitMessage, type LimitHit } from "../../limits"

/**
 * The banner above the Executions list while the signed-in person has used up a day or a month of runs
 * (see documentation/EXECUTION_LIMITS.md). Same amber look as the other run notices. A limit of 0 is
 * running switched off, which doesn't end by itself.
 */
export function LimitNotice({ hit, now }: { hit: LimitHit; now: Date }) {
    const off = hit.limit === 0
    return (
        <div role="status" className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/8 px-4 py-3.5">
            <GaugeIcon className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0">
                <p className="font-medium text-amber-800 dark:text-amber-300">{off ? "Running workflows is switched off" : "Execution limit reached"}</p>
                <p className="mt-0.5 text-sm text-amber-800/90 dark:text-amber-300/90">
                    {limitMessage(hit, now)}{" "}
                    {off
                        ? "Runs that start from the Execute button, a schedule or a webhook are skipped until an admin changes it."
                        : "Until then, runs that start from the Execute button, a schedule or a webhook are skipped."}
                </p>
            </div>
        </div>
    )
}
