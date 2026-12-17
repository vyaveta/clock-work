"use client"

import { useState, type ComponentProps } from "react"
import { toast } from "sonner"
import { ExternalLinkIcon, Loader2Icon, SparklesIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { authClient } from "@/lib/auth-client"
import { PRO_SLUG } from "../plan"

type ButtonProps = Omit<ComponentProps<typeof Button>, "onClick" | "disabled" | "type">

/**
 * Runs a call that sends the browser to Polar (checkout, or the page where a subscription is managed). When it works
 * the page is left, so the button keeps showing progress; it only comes back if something went wrong.
 */
function useGoToPolar(start: () => Promise<unknown>, failure: string) {
    const [pending, setPending] = useState(false)
    const go = async () => {
        setPending(true)
        try {
            const result = (await start()) as { error?: { message?: string } | null } | null | undefined
            if (result?.error) throw new Error(result.error.message || "Polar could not be reached.")
        } catch (error) {
            setPending(false)
            toast.error(failure, { description: error instanceof Error && error.message ? error.message : "Try again in a moment." })
        }
    }
    return { pending, go }
}

/**
 * Starts a checkout for the Pro plan at Polar. Polar takes the payment: Clock Work never sees card details.
 * `disabled` keeps it from being pressed again while a payment that was just made is still being confirmed.
 */
export function UpgradeButton({ children = "Upgrade to Pro", disabled = false, ...props }: ButtonProps & { disabled?: boolean }) {
    const { pending, go } = useGoToPolar(() => authClient.checkout({ slug: PRO_SLUG }), "Could not open checkout")
    return (
        <Button type="button" onClick={go} disabled={pending || disabled} {...props}>
            {pending ? <Loader2Icon className="animate-spin" /> : <SparklesIcon />}
            {pending ? "Opening checkout…" : children}
        </Button>
    )
}

/** Opens Polar's page for this person's subscription: payment method, invoices, cancelling and resuming. */
export function ManageBillingButton({ children = "Manage billing", ...props }: ButtonProps) {
    const { pending, go } = useGoToPolar(() => authClient.customer.portal(), "Could not open billing")
    return (
        <Button type="button" variant="outline" onClick={go} disabled={pending} {...props}>
            {pending ? <Loader2Icon className="animate-spin" /> : <ExternalLinkIcon />}
            {pending ? "Opening…" : children}
        </Button>
    )
}
