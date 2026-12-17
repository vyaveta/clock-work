import Link from "next/link"
import { GaugeIcon, SparklesIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { proDailyText } from "@/features/billing/copy"
import { limitMessage, type Allowance, type LimitHit } from "../../limits"

/**
 * The banner above the Executions list while the signed-in person has used up a day or a month of runs
 * (see documentation/EXECUTION_LIMITS.md). Same amber look as the other run notices. A limit of 0 is
 * running switched off, which doesn't end by itself. `upgrade` is set when the Pro plan would give a free
 * account more runs a day (see documentation/BILLING.md): the notice then says so and links to the billing page.
 */
export function LimitNotice({ hit, now, upgrade }: { hit: LimitHit; now: Date; upgrade?: { daily: Allowance } | null }) {
    const off = hit.limit === 0
    // The hint is about runs a day, so it only fits when a day's runs are what ran out.
    const offer = upgrade && !off && hit.period === "day" ? upgrade : null
    return (
        <div role="status" className="flex flex-wrap gap-3 rounded-xl border border-amber-500/30 bg-amber-500/8 px-4 py-3.5">
            <GaugeIcon className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0 flex-1 basis-64">
                <p className="font-medium text-amber-800 dark:text-amber-300">{off ? "Running workflows is switched off" : "Execution limit reached"}</p>
                <p className="mt-0.5 text-sm text-amber-800/90 dark:text-amber-300/90">
                    {limitMessage(hit, now)}{" "}
                    {off
                        ? "Runs that start from the Execute button, a schedule or a webhook are skipped until an admin changes it."
                        : "Until then, runs that start from the Execute button, a schedule or a webhook are skipped."}
                </p>
                {offer && (
                    <p className="mt-1 text-sm text-amber-800/90 dark:text-amber-300/90">
                        The Pro plan gives {proDailyText(offer.daily)}.
                    </p>
                )}
            </div>
            {offer && (
                <Button asChild size="sm" variant="outline" className="self-center border-amber-500/40 bg-transparent hover:bg-amber-500/10">
                    <Link href="/billing"><SparklesIcon />See Pro</Link>
                </Button>
            )}
        </div>
    )
}
