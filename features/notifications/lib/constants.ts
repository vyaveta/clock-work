/** Rules shared by the server and the pages that show notifications. */

/** What an admin may write in "What's new". */
export const ANNOUNCEMENT_TITLE_MAX = 80
export const ANNOUNCEMENT_BODY_MAX = 500

/** How many notifications the page shows at first, and adds each time "Show more" is pressed. */
export const NOTIFICATIONS_PAGE = 20
export const NOTIFICATIONS_MAX = 200

/** A notification older than this is deleted when its owner gets a new one. */
export const NOTIFICATION_KEEP_DAYS = 90

/**
 * A notification that keeps growing (a workflow that fails again and again) sends at most one push in this
 * time. Its count and its place in the list still update every time.
 */
export const PUSH_COOLDOWN_MS = 15 * 60_000

/** Devices one account can receive push on. Turning it on for an eleventh replaces the oldest. */
export const MAX_PUSH_DEVICES = 10

/** How often the unread number is looked up while a page is open. */
export const UNREAD_POLL_MS = 60_000
