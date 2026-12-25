import { NotificationType } from "@/lib/generated/prisma/enums"

/**
 * The kinds of notification, and where each one reaches a person by default. Shared by the Settings
 * page and the server, so what Settings shows is what the server does. See documentation/NOTIFICATIONS.md.
 */

/** Where a notification reaches a person. `push` is the same notification, also sent to their devices. */
export type Channels = { inApp: boolean; push: boolean }
export type NotificationSettings = Record<NotificationType, Channels>

type Entry = {
    /** In Settings: "New followers". */
    label: string
    description: string
    defaults: Channels
}

export const NOTIFICATION_TYPES: Record<NotificationType, Entry> = {
    FOLLOW: {
        label: "New followers",
        description: "Someone follows you.",
        defaults: { inApp: true, push: true },
    },
    STAR: {
        label: "Stars on your workflows",
        description: "Someone stars one of your public workflows.",
        defaults: { inApp: true, push: true },
    },
    RUN_FAILED: {
        label: "Failed runs",
        description: "A run of one of your workflows fails. Repeated failures of the same workflow add up in one notification.",
        defaults: { inApp: true, push: true },
    },
    RUN_SUCCEEDED: {
        label: "Finished runs",
        description: "A run of one of your workflows finishes without a problem. Off at first: a workflow on a schedule would fill your list.",
        defaults: { inApp: false, push: false },
    },
    LIMIT_REACHED: {
        label: "Run limit reached",
        description: "Your schedules and triggers are paused because you used up your daily or monthly runs.",
        defaults: { inApp: true, push: true },
    },
    JOB_SEARCH_WAITING: {
        label: "Your computer is off",
        description: "A scheduled or triggered job search can't reach your computer, which searches some job boards for you.",
        defaults: { inApp: true, push: true },
    },
    JOB_REPLY: {
        label: "Answers to job emails",
        description: "A company answers one of your job emails, or an email comes back because it couldn't be delivered.",
        defaults: { inApp: true, push: true },
    },
    JOB_FOLLOW_UP: {
        label: "Follow-ups to review",
        description: "A follow-up to a job email nobody answered is written and waits for you. It is only sent when you press Send.",
        defaults: { inApp: true, push: false },
    },
    QUEST_REMINDER: {
        label: "Quest reminders",
        description: "What your quests have for today, at the times you chose in Life Quests. There you also choose the devices.",
        defaults: { inApp: true, push: true },
    },
    ANNOUNCEMENT: {
        label: "What's new",
        description: "News about new features from the Clock Work team. It only appears in your notifications, never as a pop-up.",
        defaults: { inApp: true, push: true },
    },
}

/** How Settings groups the types, in the order they are shown. */
export const NOTIFICATION_GROUPS: readonly { id: string; label: string; types: readonly NotificationType[] }[] = [
    { id: "people", label: "People", types: [NotificationType.FOLLOW, NotificationType.STAR] },
    { id: "runs", label: "Your workflows", types: [NotificationType.RUN_FAILED, NotificationType.RUN_SUCCEEDED, NotificationType.LIMIT_REACHED, NotificationType.JOB_SEARCH_WAITING] },
    { id: "jobs", label: "Your job search", types: [NotificationType.JOB_REPLY, NotificationType.JOB_FOLLOW_UP] },
    { id: "quests", label: "Your life quests", types: [NotificationType.QUEST_REMINDER] },
    { id: "news", label: "Clock Work", types: [NotificationType.ANNOUNCEMENT] },
]

/** A push only goes out for a notification that is also in the list, so "push" without "in the app" means nothing. */
export const normalizeChannels = ({ inApp, push }: Channels): Channels => ({ inApp, push: inApp && push })

/** What someone gets for a type: their own choice, or the default when they never made one. */
export const channelsFor = (type: NotificationType, saved?: Channels | null): Channels =>
    normalizeChannels(saved ?? NOTIFICATION_TYPES[type].defaults)

/** Every type with its channels, from the rows someone saved (a type without a row follows its default). */
export function settingsFrom(rows: readonly { type: string; inApp: boolean; push: boolean }[]): NotificationSettings {
    const settings = Object.fromEntries(
        Object.values(NotificationType).map((type) => [type, channelsFor(type)]),
    ) as NotificationSettings
    for (const row of rows) {
        // A row for a type this version doesn't know (a rolled-back deploy) is ignored.
        if (Object.hasOwn(settings, row.type)) settings[row.type as NotificationType] = normalizeChannels(row)
    }
    return settings
}
