import { APP_NAME } from "@/config/site"

/** When the policies below last changed. Update it whenever the text of either page changes. */
export const LEGAL_UPDATED = "25 December 2026"

/**
 * Who people write to about privacy and the terms. Set NEXT_PUBLIC_CONTACT_EMAIL in the deployment; without it the
 * pages point to the Feedback page inside the app, which reaches the same people.
 */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || ""

export const LEGAL_NAME = APP_NAME
