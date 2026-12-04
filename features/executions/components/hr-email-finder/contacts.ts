/** Pure rules for deciding which addresses and websites belong to a company. */

export type ContactType = "hiring" | "general";
export type Contact = { email: string; type: ContactType; source: string };

export const hiringMailbox = /^(?:hr|humanresources|careers?|jobs?|recruit(?:ment|er|ers|ing)?|talent(?:acquisition)?|people|hiring|resumes?|cv|join(?:us)?|workwithus)(?:\d*)(?:[._+-]|$)/i;
const generalMailbox = /^(?:info|contact(?:us)?|hello|hi|enquir(?:y|ies)|inquir(?:y|ies)|office|admin|connect|reachus|mail)(?:\d*)(?:[._+-]|$)/i;
const ignoredMailbox = /^(?:no-?reply|do-?not-?reply|example|test|your-?name|name|email|user|privacy|abuse|dpo|legal|security|webmaster|website|postmaster|unsubscribe|sales|billing|support)(?:[._+-]|$)/i;
const ignoredDomains = /(?:^|\.)(?:example\.(?:com|org)|domain\.com|email\.com|sentry\.io|wixpress\.com|yourcompany\.com)$/i;
// Pictures such as logo@2x.png look like addresses.
const assetSuffix = /\.(?:png|jpe?g|gif|svg|webp|css|js)$/i;

const genericCompanyWords = new Set([
    "the", "and", "pvt", "private", "ltd", "limited", "llp", "llc", "inc", "corp", "corporation", "company", "co",
    "group", "global", "india", "technologies", "technology", "tech", "solutions", "services", "software",
    "systems", "labs", "consulting", "consultancy", "international", "digital", "enterprises",
]);

export const companyTokens = (company: string) => {
    const words = company.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 1);
    const distinctive = words.filter((word) => !genericCompanyWords.has(word));
    return distinctive.length ? distinctive : words;
};

/** True when the host or page title names the company. */
export const looksLikeCompanySite = (company: string, host: string, title: string) => {
    const tokens = companyTokens(company);
    if (!tokens.length) return false;
    const compactHost = host.toLowerCase().replace(/^www\./, "").replace(/[^a-z0-9]/g, "");
    if (compactHost.includes(tokens.join("")) || (tokens[0].length >= 4 && compactHost.includes(tokens[0]))) return true;
    const titleWords = new Set(title.toLowerCase().split(/[^a-z0-9]+/));
    return tokens.every((token) => titleWords.has(token));
};

const sameDomain = (emailDomain: string, siteHost: string) => {
    const host = siteHost.toLowerCase().replace(/^www\./, "");
    return emailDomain === host || emailDomain.endsWith(`.${host}`) || host.endsWith(`.${emailDomain}`);
};

/**
 * Returns the contact type, or null to discard the address.
 * - On a company site, only that company's own domain is accepted, apart from
 *   hiring addresses next to recruiting wording (parent or sister domains).
 * - Elsewhere (job posts, search snippets) general inboxes are never accepted.
 */
export const classifyEmail = (email: string, options: { recruitingContext: boolean; siteHost?: string }): ContactType | null => {
    const [localPart, domain] = email.toLowerCase().split("@");
    if (!localPart || !domain || assetSuffix.test(domain) || ignoredDomains.test(domain) || ignoredMailbox.test(localPart)) return null;
    const onSite = options.siteHost ? sameDomain(domain, options.siteHost) : false;
    if (hiringMailbox.test(localPart)) return !options.siteHost || onSite || options.recruitingContext ? "hiring" : null;
    if (generalMailbox.test(localPart)) return onSite ? "general" : null;
    return options.recruitingContext && (!options.siteHost || onSite) ? "hiring" : null;
};

/** Hiring addresses first; each address once. */
export const rankContacts = (contacts: Contact[]) => {
    const unique = new Map<string, Contact>();
    for (const contact of contacts) {
        const existing = unique.get(contact.email);
        if (!existing || (existing.type === "general" && contact.type === "hiring")) unique.set(contact.email, contact);
    }
    return [...unique.values()].sort((a, b) => Number(a.type === "general") - Number(b.type === "general"));
};

const relevantPath = /(contact|career|job|vacanc|recruit|hiring|join|work-with|people|team|about|privacy|legal|imprint|impressum)/i;

/** Picks the pages of a sitemap most likely to publish an address, best first. */
export const pickSitemapPages = (xml: string, siteHost: string, limit = 8) => {
    const host = siteHost.toLowerCase().replace(/^www\./, "");
    const urls = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)].map((match) => match[1].replace(/&amp;/g, "&"));
    return urls
        .filter((value) => {
            try {
                const url = new URL(value);
                return url.hostname.replace(/^www\./, "") === host && relevantPath.test(url.pathname) && !/\.(xml|pdf|jpe?g|png)$/i.test(url.pathname);
            } catch {
                return false;
            }
        })
        // Short paths are section pages; long ones are usually individual posts.
        .sort((a, b) => a.length - b.length)
        .slice(0, limit);
};

/** Likely domains for a company, used when no link is known and search is unavailable. */
export const guessDomains = (company: string) => {
    const tokens = companyTokens(company.replace(/\(.*?\)|\s[-–|]\s.*$/g, ""));
    const words = company.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    // "7-Eleven" or "Safety Mojo" are usually written as one word; very short names are too ambiguous.
    const stems = [...new Set([tokens.join(""), words.slice(0, 2).join(""), tokens.join("-")])].filter((stem) => stem.length >= 4);
    return stems.flatMap((stem) => [".com", ".in", ".io", ".ai", ".co"].map((ending) => `https://${stem}${ending}`));
};

/** A guessed domain counts only if the page itself names the company and is not a parked domain. */
export const titleNamesCompany = (company: string, title: string) => {
    if (/for sale|buy this domain|domain (?:is )?parked|parking|coming soon/i.test(title)) return false;
    // The whole name must appear, so "Cypress Group" does not match a page titled just "Cypress".
    const tokens = company.replace(/\(.*?\)|\s[-–|]\s.*$/g, "").toLowerCase().split(/[^a-z0-9]+/)
        .filter((word) => word && !/^(?:the|pvt|private|ltd|limited|llp|llc|inc|corp|corporation)$/.test(word));
    if (!tokens.length) return false;
    const words = title.toLowerCase().split(/[^a-z0-9]+/);
    return tokens.every((token) => words.includes(token)) || words.includes(tokens.join(""));
};
