/** Rules for the public profile, shared by its form and the server that checks it. */

export const MAX_BIO_LENGTH = 300
export const MAX_LINK_LENGTH = 200

type Site = {
    key: string
    label: string
    /** Addresses a link must be on (subdomains too). Null: any public website. */
    hosts: readonly string[] | null
    example: string
    /** The profile link for a bare username, for sites that have them. */
    fromHandle: ((handle: string) => string) | null
}

/** The links a profile can show, in the order they're shown. */
export const SOCIAL_SITES = [
    { key: "linkedin", label: "LinkedIn", hosts: ["linkedin.com"], example: "linkedin.com/in/your-name", fromHandle: (handle) => `https://www.linkedin.com/in/${handle}` },
    { key: "github", label: "GitHub", hosts: ["github.com"], example: "github.com/your-name", fromHandle: (handle) => `https://github.com/${handle}` },
    { key: "x", label: "X", hosts: ["x.com", "twitter.com"], example: "x.com/your-name", fromHandle: (handle) => `https://x.com/${handle}` },
    { key: "instagram", label: "Instagram", hosts: ["instagram.com"], example: "instagram.com/your-name", fromHandle: (handle) => `https://www.instagram.com/${handle}` },
    { key: "youtube", label: "YouTube", hosts: ["youtube.com"], example: "youtube.com/@your-channel", fromHandle: (handle) => `https://www.youtube.com/@${handle}` },
    { key: "website", label: "Website", hosts: null, example: "your-site.com", fromHandle: null },
] as const satisfies readonly Site[]

export type SocialKey = (typeof SOCIAL_SITES)[number]["key"]
export type SocialLinks = Record<SocialKey, string>

export const EMPTY_LINKS: SocialLinks = { linkedin: "", github: "", x: "", instagram: "", youtube: "", website: "" }

const HANDLE = /^@?([A-Za-z0-9_](?:[A-Za-z0-9._-]{0,98}[A-Za-z0-9_])?)$/
const IP_HOST = /^(\d{1,3}\.){3}\d{1,3}$|^\[/

/**
 * Turns what someone typed ("octocat", "@octocat", "github.com/octocat") into a full https link for
 * that site, or says what's wrong. Only http(s) links on the site's own address are kept, so a link
 * on a profile can't run script or point somewhere it doesn't claim to.
 */
export function normalizeSocialLink(key: SocialKey, value: string): { url: string | null } | { error: string } {
    const site: Site | undefined = SOCIAL_SITES.find((item) => item.key === key)
    const text = value.trim()
    if (!site || !text) return { url: null }
    if (text.length > MAX_LINK_LENGTH) return { error: "That link is too long." }

    const handle = site.fromHandle && (text.startsWith("@") || !/[./:]/.test(text)) ? HANDLE.exec(text) : null
    if (site.fromHandle && handle) return { url: site.fromHandle(handle[1]) }

    const hint = site.hosts
        ? `Use your ${site.label} link, like ${site.example}${site.fromHandle ? ", or your @username" : ""}.`
        : `Use a website link, like ${site.example}.`
    let url: URL
    try {
        url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`)
    } catch {
        return { error: hint }
    }
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) return { error: hint }

    const host = url.hostname.toLowerCase()
    if (site.hosts) {
        if (!site.hosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) return { error: hint }
        if (!url.pathname.replace(/\/+$/, "")) return { error: `Add your profile's address, like ${site.example}.` }
        url.protocol = "https:"
    } else if (!host.includes(".") || host.endsWith(".") || IP_HOST.test(host)) {
        return { error: hint }
    }
    return { url: url.toString() }
}

/** Short text for a link: the username for a social site, the address for a website. */
export function socialLinkText(key: SocialKey, url: string) {
    try {
        const parsed = new URL(url)
        if (key === "website") return `${parsed.host.replace(/^www\./, "")}${parsed.pathname.replace(/\/+$/, "")}`
        const last = parsed.pathname.split("/").filter(Boolean).pop()
        return last ? decodeURIComponent(last) : parsed.host
    } catch {
        return url
    }
}

/** A profile's links that are set, in display order. */
export function socialLinksOf(profile: Partial<Record<SocialKey, string | null>> | null | undefined) {
    return SOCIAL_SITES.flatMap((site) => {
        const url = profile?.[site.key]
        return url ? [{ key: site.key, label: site.label, url }] : []
    })
}

/** Trimmed, with Windows line breaks and runs of blank lines tidied. */
export const normalizeBio = (value: string) => value.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim()
