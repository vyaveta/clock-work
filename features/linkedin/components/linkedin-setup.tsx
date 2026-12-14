"use client"

import { ArrowUpRightIcon } from "lucide-react"
import { CopyRedirectUri } from "@/features/meta/components/meta-setup"
import { cn } from "@/lib/utils"

export const LINKEDIN_CALLBACK_PATH = "/api/linkedin/callback"

/** The one-time LinkedIn app setup. `last` is the final step: where the Client ID and secret go. */
export function LinkedInSetupSteps({ last, className }: { last: React.ReactNode; className?: string }) {
    return (
        <ol className={cn("list-decimal space-y-2 pl-4", className)}>
            <li>
                Create an app at{" "}
                <a href="https://www.linkedin.com/developers/apps" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline">
                    linkedin.com/developers<ArrowUpRightIcon className="size-3" />
                </a>
                . LinkedIn asks for a company Page to attach it to; a free one you create yourself works.
            </li>
            <li>
                On the app&apos;s Products tab, add <span className="font-medium">Share on LinkedIn</span> and{" "}
                <span className="font-medium">Sign In with LinkedIn using OpenID Connect</span>. Both are free.
            </li>
            <li>
                On its Auth tab, add this as an authorized redirect URL:
                <CopyRedirectUri path={LINKEDIN_CALLBACK_PATH} className="mt-1" />
            </li>
            <li>{last}</li>
        </ol>
    )
}

export const SIGN_IN_LIMIT_NOTE =
    "LinkedIn signs apps out after 60 days, so you press Reconnect every two months. Posting as a company Page needs LinkedIn's review and is not supported."
