import { NotificationType } from "@/lib/generated/prisma/enums"

/**
 * What a notification says, from what was recorded about it. The list and the push messages both use this,
 * so they read the same. A name is only used while its owner's profile is public: callers pass `actor: null`
 * for a private or deleted one, and the text says "Someone".
 */

export type Rendered = { title: string; body: string | null; href: string | null }

export type RenderInput = {
    type: NotificationType
    /** How many events the notification stands for. */
    count: number
    /** The workflow's name when it happened. For an answer to a job email or a quest, the whole line. */
    subject: string | null
    detail: string | null
    executionId: string | null
    /** Who did it, or null when that is unknown, or their profile is private. */
    actor: { id: string; name: string } | null
    /** The workflow's address in Explore, when it has one. */
    publicId: string | null
    announcement: { title: string; body: string; href: string | null } | null
}

/** One line of text: runs of spaces and line breaks become one space, and it is cut to `max` characters. */
export function clip(text: string, max: number) {
    const line = text.replace(/\s+/g, " ").trim()
    return line.length > max ? `${line.slice(0, Math.max(0, max - 1)).trimEnd()}…` : line
}

/** The unread number as it fits on a badge: "3", or "99+" for anything above that. */
export const unreadLabel = (count: number) => (count > 99 ? "99+" : String(count))

const NAME_MAX = 60
const quoted = (name: string | null) => (name?.trim() ? `“${clip(name, NAME_MAX)}”` : null)
const whoIs = (actor: RenderInput["actor"]) => (actor ? clip(actor.name, NAME_MAX) || "Someone" : "Someone")
const times = (count: number) => (count > 1 ? ` ${count.toLocaleString("en")} times` : "")

const runLink = (executionId: string | null) => (executionId ? `/executions/${encodeURIComponent(executionId)}` : "/executions")

export function renderNotification(input: RenderInput): Rendered {
    switch (input.type) {
        case NotificationType.FOLLOW:
            return {
                title: `${whoIs(input.actor)} started following you`,
                body: null,
                href: input.actor ? `/people/${encodeURIComponent(input.actor.id)}` : null,
            }
        case NotificationType.STAR:
            return {
                title: `${whoIs(input.actor)} starred ${quoted(input.subject) ?? "one of your workflows"}`,
                body: null,
                href: input.publicId ? `/explore/${encodeURIComponent(input.publicId)}` : null,
            }
        case NotificationType.RUN_FAILED:
            return {
                title: `${quoted(input.subject) ?? "A workflow"} failed${times(input.count)}`,
                body: input.detail ? clip(input.detail, 200) : null,
                href: runLink(input.executionId),
            }
        case NotificationType.RUN_SUCCEEDED:
            return {
                title: `${quoted(input.subject) ?? "A workflow"} finished${times(input.count)}`,
                body: null,
                href: runLink(input.executionId),
            }
        case NotificationType.LIMIT_REACHED:
            return {
                title: "You've reached your run limit",
                body: input.detail ? clip(input.detail, 200) : null,
                href: "/billing",
            }
        case NotificationType.JOB_SEARCH_WAITING:
            return {
                title: input.subject ? `${quoted(input.subject)}: the job search computer is off` : "The job search computer is off",
                body: input.detail ? clip(input.detail, 200) : null,
                href: input.executionId ? runLink(input.executionId) : null,
            }
        case NotificationType.JOB_REPLY:
            return {
                title: input.subject ? clip(input.subject, 120) : "There is an answer to a job email",
                body: input.detail ? clip(input.detail, 200) : null,
                // The panel with the latest answers.
                href: "/campaigns/jobs#answers",
            }
        case NotificationType.JOB_FOLLOW_UP:
            return {
                title: input.count > 1 ? `${input.count.toLocaleString("en")} follow-ups are ready to review` : "A follow-up is ready to review",
                body: input.count > 1 || !input.subject ? "Nothing is sent until you press Send." : `${clip(input.subject, 120)}. Nothing is sent until you press Send.`,
                href: "/campaigns/jobs/prepared",
            }
        case NotificationType.QUEST_REMINDER:
            return {
                title: input.subject ? clip(input.subject, 160) : "Your quests for today",
                body: input.detail ? clip(input.detail, 200) : null,
                href: "/campaigns/quests",
            }
        case NotificationType.ANNOUNCEMENT:
            return {
                title: input.announcement?.title ?? "What's new",
                body: input.announcement?.body ?? null,
                href: input.announcement?.href ?? null,
            }
    }
}
