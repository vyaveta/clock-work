/**
 * The link on a "What's new" message. Only an admin writes one, but it ends up in other people's lists and
 * in push messages, so it is held to the same rules wherever it is checked: the admin's form, the server,
 * and the page that shows it.
 */

export const MAX_LINK_LENGTH = 300

const IP_HOST = /^(\d{1,3}\.){3}\d{1,3}$|^\[/
/** Whitespace, control characters and backslashes: browsers read some of them as part of another address. */
const UNSAFE_CHARACTERS = /[\s\\\u0000-\u001f\u007f]/

/**
 * A page in the app ("/explore") or an https address. Blank is allowed and means no link. Anything else
 * (javascript:, data:, http:, "//other-site", a path into the API) is refused with a sentence for the form.
 */
export function cleanLink(value: string): { href: string | null } | { error: string } {
    const text = value.trim()
    if (!text) return { href: null }
    const hint = "Use a page in Clock Work, like /explore, or a full https:// link."
    if (text.length > MAX_LINK_LENGTH) return { error: "That link is too long." }
    if (UNSAFE_CHARACTERS.test(text)) return { error: hint }

    if (text.startsWith("/")) {
        // "//other-site.com" is a link to another site written as if it were a page here.
        if (text.startsWith("//")) return { error: hint }
        let url: URL
        try {
            url = new URL(text, "https://clock-work.invalid")
        } catch {
            return { error: hint }
        }
        if (url.origin !== "https://clock-work.invalid") return { error: hint }
        if (/^\/api(\/|$)/i.test(url.pathname)) return { error: "Link to a page, not to the API." }
        return { href: `${url.pathname}${url.search}${url.hash}` }
    }

    let url: URL
    try {
        url = new URL(text)
    } catch {
        return { error: hint }
    }
    const host = url.hostname.toLowerCase()
    if (url.protocol !== "https:" || url.username || url.password) return { error: hint }
    if (!host.includes(".") || host.endsWith(".") || IP_HOST.test(host)) return { error: hint }
    return { href: url.toString() }
}

/** A page in the app, as opposed to another site. */
export const isPageLink = (href: string) => href.startsWith("/") && !href.startsWith("//")
