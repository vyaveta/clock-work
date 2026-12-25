"use client"

import Link from "next/link"
import { formatDistanceToNowStrict } from "date-fns"
import { CheckIcon, CircleAlertIcon, CircleCheckIcon, GaugeIcon, MailOpenIcon, MailPlusIcon, MonitorOffIcon, ScrollTextIcon, SparklesIcon, StarIcon, UserPlusIcon, XIcon, type LucideIcon } from "lucide-react"
import type { inferRouterOutputs } from "@trpc/server"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { UserAvatar } from "@/components/user-avatar"
import { NotificationType } from "@/lib/generated/prisma/enums"
import { cn } from "@/lib/utils"
import type { AppRouter } from "@/trpc/routers/_app"
import { isPageLink } from "../lib/link"

export type NotificationRow = inferRouterOutputs<AppRouter>["notifications"]["list"]["items"][number]

const LOOK: Record<NotificationType, { icon: LucideIcon; tone: string }> = {
    FOLLOW: { icon: UserPlusIcon, tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
    STAR: { icon: StarIcon, tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
    RUN_FAILED: { icon: CircleAlertIcon, tone: "bg-destructive/10 text-destructive" },
    RUN_SUCCEEDED: { icon: CircleCheckIcon, tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
    LIMIT_REACHED: { icon: GaugeIcon, tone: "bg-orange-500/10 text-orange-600 dark:text-orange-400" },
    ANNOUNCEMENT: { icon: SparklesIcon, tone: "bg-primary/10 text-primary" },
    JOB_SEARCH_WAITING: { icon: MonitorOffIcon, tone: "bg-orange-500/10 text-orange-600 dark:text-orange-400" },
    JOB_REPLY: { icon: MailOpenIcon, tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
    JOB_FOLLOW_UP: { icon: MailPlusIcon, tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
    QUEST_REMINDER: { icon: ScrollTextIcon, tone: "bg-primary/10 text-primary" },
}

/** The round picture at the left: the person's photo for a follow or a star, otherwise an icon for the type. */
export function NotificationLead({ type, actor, className }: { type: NotificationType; actor: NotificationRow["actor"]; className?: string }) {
    const { icon: Icon, tone } = LOOK[type]
    if (actor) return <UserAvatar name={actor.name} image={actor.image} className={cn("size-9", className)} />
    return (
        <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", tone, className)}>
            <Icon className="size-4" />
        </span>
    )
}

/** "5 minutes ago". It only runs in the browser: the list is loaded there, so server and browser never disagree. */
function Ago({ date }: { date: Date }) {
    return (
        <time dateTime={date.toISOString()} title={date.toLocaleString()}>
            {formatDistanceToNowStrict(date, { addSuffix: true })}
        </time>
    )
}

/**
 * One notification. Opening it (the title and text are the link) marks it read and goes where it points;
 * the buttons at the right mark it read or remove it. A notification without a place to go can still be marked read.
 */
export function NotificationItem({ item, onRead, onDismiss }: {
    item: NotificationRow
    onRead: (id: string) => void
    onDismiss: (id: string) => void
}) {
    const open = () => {
        if (!item.read) onRead(item.id)
    }
    const text = (
        <>
            <span className={cn("block text-sm", item.read ? "font-medium text-foreground/90" : "font-semibold")}>{item.title}</span>
            {item.body && <span className="mt-0.5 line-clamp-3 block text-sm whitespace-pre-line text-muted-foreground">{item.body}</span>}
        </>
    )
    const linkClass = "block rounded-sm outline-none hover:[&>span:first-child]:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"

    return (
        <li className={cn("group relative flex gap-3 px-4 py-3.5 transition-colors sm:px-5", !item.read && "bg-primary/[0.04]")}>
            {!item.read && <span aria-hidden className="absolute top-[1.45rem] left-1.5 size-1.5 rounded-full bg-primary sm:left-2" />}
            <NotificationLead type={item.type} actor={item.actor} />
            <div data-pika="private" className="min-w-0 flex-1">
                {item.href ? (
                    isPageLink(item.href) ? (
                        <Link href={item.href} onClick={open} className={linkClass}>{text}</Link>
                    ) : (
                        <a href={item.href} target="_blank" rel="noopener noreferrer" onClick={open} className={linkClass}>{text}</a>
                    )
                ) : (
                    <div>{text}</div>
                )}
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    {!item.read && <span className="sr-only">Unread. </span>}
                    <Ago date={item.occurredAt} />
                    {item.type === NotificationType.ANNOUNCEMENT && <Badge variant="secondary">What&apos;s new</Badge>}
                </p>
            </div>
            {/* Tucked away until hovered or focused, but only with a mouse: a touch screen has no hover to bring them back. */}
            <div className="flex shrink-0 items-start gap-0.5 sm:pointer-fine:opacity-0 sm:pointer-fine:transition-opacity sm:pointer-fine:group-focus-within:opacity-100 sm:pointer-fine:group-hover:opacity-100">
                {!item.read && (
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button variant="ghost" size="icon-sm" onClick={() => onRead(item.id)} aria-label="Mark as read">
                                <CheckIcon />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent>Mark as read</TooltipContent>
                    </Tooltip>
                )}
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button variant="ghost" size="icon-sm" onClick={() => onDismiss(item.id)} aria-label="Remove this notification">
                            <XIcon />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>Remove</TooltipContent>
                </Tooltip>
            </div>
        </li>
    )
}
