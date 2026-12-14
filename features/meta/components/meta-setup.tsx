"use client"

import { useState, useSyncExternalStore } from "react"
import { ArrowUpRightIcon, CheckIcon, CopyIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const noSubscribe = () => () => {}

/** Where a sign-in sends people back to. It depends on the address Clock Work is opened at. */
export function useRedirectUri(path = "/api/meta/callback") {
    return useSyncExternalStore(noSubscribe, () => `${window.location.origin}${path}`, () => path)
}

export function CopyRedirectUri({ className, path }: { className?: string; path?: string }) {
    const redirect = useRedirectUri(path)
    const [copied, setCopied] = useState(false)
    const copy = async () => {
        await navigator.clipboard.writeText(redirect)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
    }

    return (
        <span className={cn("flex items-center gap-1 rounded-md border bg-background py-1 pr-1 pl-2", className)}>
            <code className="min-w-0 flex-1 truncate font-mono text-xs" title={redirect}>{redirect}</code>
            <Button type="button" variant="ghost" size="icon" className={cn("size-6", copied && "text-primary")} onClick={copy} aria-label="Copy redirect URI">
                {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
            </Button>
        </span>
    )
}

/** The one-time Meta app setup. `last` is the final step: where the App ID and secret go. */
export function MetaSetupSteps({ last, className }: { last: React.ReactNode; className?: string }) {
    return (
        <ol className={cn("list-decimal space-y-2 pl-4", className)}>
            <li>
                Create an app at{" "}
                <a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline">
                    developers.facebook.com<ArrowUpRightIcon className="size-3" />
                </a>{" "}
                with the use cases for managing a Page and Instagram content. It is free.
            </li>
            <li>
                In the app&apos;s Facebook Login settings, add this as a valid OAuth redirect URI:
                <CopyRedirectUri className="mt-1" />
            </li>
            <li>{last}</li>
        </ol>
    )
}

export const DEVELOPMENT_MODE_NOTE =
    "While the app is in development mode, only people with a role on it can connect, which covers your own Pages. Meta's App Review, also free, opens it to others."
