/**
 * Which addresses a push subscription may have. The server sends each push message by calling the address
 * the browser gave it, so an address that anyone could set would let them make the server call any https
 * address. Only the push services of the browsers that exist today are accepted: Chrome, Edge, Opera and
 * Brave (Google), Firefox (Mozilla), Safari (Apple) and Windows. A browser with another push service is
 * told it isn't supported rather than trusted.
 */
const PUSH_SERVICES = [
    "fcm.googleapis.com",
    "push.services.mozilla.com",
    "push.apple.com",
    "notify.windows.com",
] as const

export const MAX_ENDPOINT_LENGTH = 1000

export function isPushEndpoint(value: string) {
    if (value.length > MAX_ENDPOINT_LENGTH) return false
    let url: URL
    try {
        url = new URL(value)
    } catch {
        return false
    }
    if (url.protocol !== "https:" || url.username || url.password) return false
    if (url.port && url.port !== "443") return false
    const host = url.hostname.toLowerCase()
    return PUSH_SERVICES.some((service) => host === service || host.endsWith(`.${service}`))
}

/** The keys that come with a subscription, as base64url text of a plausible length. */
const BASE64URL = /^[A-Za-z0-9_-]+$/
export const isSubscriptionKey = (value: string, { min, max }: { min: number; max: number }) =>
    value.length >= min && value.length <= max && BASE64URL.test(value)
