"use client"

import Link from "next/link"
import { BellIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useUnreadCount } from "../hooks/use-notifications"
import { unreadLabel } from "../lib/copy"

/**
 * The bell in the page header. It is a plain link to the Notifications page, with the unread number on it:
 * it never opens a panel or shows a message of its own.
 */
export function NotificationBell({ signedIn }: { signedIn: boolean }) {
    const { data: unread = 0 } = useUnreadCount(signedIn)
    if (!signedIn) return null
    return (
        <Button variant="ghost" size="icon" asChild className="relative text-muted-foreground hover:text-foreground">
            <Link href="/notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} title="Notifications">
                <BellIcon />
                {unread > 0 && (
                    <span
                        aria-hidden
                        className={cn(
                            "absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[0.625rem] leading-none font-semibold text-primary-foreground tabular-nums",
                        )}
                    >
                        {unreadLabel(unread)}
                    </span>
                )}
            </Link>
        </Button>
    )
}
