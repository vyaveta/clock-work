"use client"

import { CircleAlertIcon, CircleCheckIcon, CircleHelpIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useCheckCredential } from "../hooks/use-credentials"

export type KeyCheck = ReturnType<typeof useKeyCheck>

/** Asks the service whether a saved key still works. It costs nothing and uses nothing up. */
export function useKeyCheck(id: string) {
    const check = useCheckCredential()
    return {
        run: () => check.mutate({ id }),
        busy: check.isPending,
        result: check.error ? { ok: false as const, definitive: false, message: check.error.message } : check.data ?? null,
    }
}

export const CheckButton = ({ check, name }: { check: KeyCheck; name: string }) => (
    <Button type="button" variant="outline" size="xs" disabled={check.busy} onClick={check.run} aria-label={`Check that ${name} works`}>
        {check.busy && <Spinner className="size-3" />}
        {check.busy ? "Checking…" : "Check"}
    </Button>
)

/** What the service answered. The element is always there, so an answer is read out when it arrives. */
export function CheckResult({ check: { result, busy }, className = "" }: { check: KeyCheck; className?: string }) {
    const shown = busy ? null : result
    const [Icon, color] = shown?.ok
        ? [CircleCheckIcon, "text-emerald-700 dark:text-emerald-400"]
        : shown?.definitive
            ? [CircleAlertIcon, "text-destructive"]
            : [CircleHelpIcon, "text-muted-foreground"]
    return (
        <div role="status">
            {shown && (
                <p className={`flex items-start gap-1.5 text-xs ${color} ${className}`}>
                    <Icon className="mt-px size-3.5 shrink-0" />
                    <span className="min-w-0 break-words">{shown.ok ? shown.note ?? "It works" : shown.message}</span>
                </p>
            )}
        </div>
    )
}
