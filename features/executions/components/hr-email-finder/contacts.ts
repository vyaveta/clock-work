/** Pure rules for deciding which addresses and websites belong to a company. */

export type ContactType = "hiring" | "general";
export type Contact = { email: string; type: ContactType; source: string };

export const hiringMailbox = /^(?:hr|hrd|hrteam|hrm|humanresources?|careers?|jobs?|recruit(?:ment|er|ers|ing)?|talent(?:acquisition)?|people|hiring|resumes?|cv|join(?:us)?|workwithus|apply|applications?|placements?|staffing|opportunit(?:y|ies)|vacanc(?:y|ies)|campus|internships?)(?:\d*)(?:[._+-]|$)/i;
const generalMailbox = /^(?:info|contact(?:us)?|hello|hi|enquir(?:y|ies)|inquir(?:y|ies)|office|admin|connect|reachus|mail)(?:\d*)(?:[._+-]|$)/i;
const ignoredMailbox = /^(?:no-?reply|do-?not-?reply|example|test|your-?name|name|email|user|privacy|abuse|dpo|legal|security|webmaster|website|postmaster|unsubscribe|sales|billing|support|grievances?|complaints?|vendors?|press|media|investors?|partners?|compliance|finance|accounts?|procurement|purchases?|ethics|whistle-?blow\w*|audit|tax|invoices?|orders?|feedback|marketing|sponsorships?|donations?|events?)(?:[._+-]|$)/i;
const ignoredDomains = /(?:^|\.)(?:example\.(?:com|org)|domain\.com|email\.com|sentry\.io|sentry-next\.wixpress\.com|wixpress\.com|yourcompany\.com|company\.com)$/i;
// Pictures such as logo@2x.png look like addresses.
const assetSuffix = /\.(?:png|jpe?g|gif|svg|webp|css|js)$/i;
// Recruiting systems give each employer an inbox that files emailed resumes as applications.
const recruitingInbox = /(?:^|\.)zohorecruitmail\.(?:com|in|eu|com\.au)$/i;
// Subdomains for alumni, investors or customers, as in contact@alumni.acme.com, are not for job seekers.
const ignoredSubdomain = /(?:^|\.)(?:alumni|investors?|ir|press|media|newsroom|support|help(?:desk)?|status|community|forums?|events?|shop|store|billing|marketing|newsletters?)$/i;

// Second-level endings such as co.in, where the company's own name is one label further left.
const sharedEndings = /^(?:co|com|org|net|ac|gov|edu|ltd|plc|firm|gen|ind)\.[a-z]{2}$/i;

/** The registrable part of a host: careers.acme.co.in -> acme.co.in. */
export const baseDomain = (host: string) => {
    const labels = host.toLowerCase().replace(/^www\./, "").split(".").filter(Boolean);
    const keep = labels.length > 2 && sharedEndings.test(labels.slice(-2).join(".")) ? 3 : 2;
    return labels.slice(-keep).join(".");
};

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

/** Names that hide the employer, such as "Confidential" or "Company not listed". */
export const isUnnamedCompany = (company: string) => {
    const name = company.trim();
    return !companyTokens(name).length
        || /^(?:confidential|company not listed|not disclosed|undisclosed|n\/?a|stealth(?:\s+(?:mode|startup))?)$/i.test(name)
        || /^(?:hiring\s+for\s+)?(?:an?\s+|our\s+)?(?:leading|reputed|top|well[- ]known|growing|large|prominent|renowned)\b.*\b(?:company|firm|organi[sz]ation|mnc|startup|client|brand)\b/i.test(name);
};

/** The words of a company's name, without legal endings or notes such as "(India)" or " - Hiring". */
export const nameWords = (company: string) => company.replace(/\(.*?\)|\s[-–|]\s.*$/g, "").toLowerCase().split(/[^a-z0-9]+/)
    .filter((word) => word && !/^(?:the|pvt|private|ltd|limited|llp|llc|inc|corp|corporation|plc|gmbh)$/.test(word));

/**
 * True when a site found by search belongs to the company: its host spells the whole name, or its title or text uses it.
 * A shared first word is not enough, since thegatewaycorp.com is not Gateway Software Solutions.
 */
export const pageNamesCompany = (company: string, host: string, text: string) => {
    const words = nameWords(company);
    if (!words.length) return false;
    const compactHost = host.toLowerCase().replace(/^www\./, "").replace(/[^a-z0-9]/g, "");
    if (compactHost.includes(words.join(""))) return true;
    return ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `.includes(` ${words.join(" ")} `);
};

const sameDomain = (emailDomain: string, siteHost: string) => {
    const host = siteHost.toLowerCase().replace(/^www\./, "");
    return emailDomain === host || emailDomain.endsWith(`.${host}`) || host.endsWith(`.${emailDomain}`);
};

/**
 * Returns the contact type, or null to discard the address.
 * - With company domains known, only addresses on them count, apart from hiring
 *   addresses next to recruiting wording (parent or sister domains) and recruiting-system inboxes.
 * - Without them (job posts, search snippets) general inboxes are never accepted.
 */
export const classifyEmail = (email: string, options: { recruitingContext: boolean; siteHost?: string; companyDomains?: string[] }): ContactType | null => {
    const [localPart, domain] = email.toLowerCase().split("@");
    if (!localPart || !domain || assetSuffix.test(domain) || ignoredDomains.test(domain) || ignoredMailbox.test(localPart)) return null;
    // Only the part left of the registrable domain, so a company called media.net still counts.
    if (ignoredSubdomain.test(domain.slice(0, Math.max(0, domain.length - baseDomain(domain).length - 1)))) return null;
    const domains = [...(options.companyDomains ?? []), ...(options.siteHost ? [options.siteHost] : [])];
    const onSite = domains.some((host) => sameDomain(domain, host));
    if (recruitingInbox.test(domain)) return domains.length === 0 || options.recruitingContext || hiringMailbox.test(localPart) ? "hiring" : null;
    if (hiringMailbox.test(localPart)) return !domains.length || onSite || options.recruitingContext ? "hiring" : null;
    if (generalMailbox.test(localPart)) return onSite ? "general" : null;
    return options.recruitingContext && (!domains.length || onSite) ? "hiring" : null;
};

/** Hiring addresses first, on the company's own domain before others; each address once. */
export const rankContacts = (contacts: Contact[], companyDomain?: string) => {
    const unique = new Map<string, Contact>();
    for (const contact of contacts) {
        const existing = unique.get(contact.email);
        if (!existing || (existing.type === "general" && contact.type === "hiring")) unique.set(contact.email, contact);
    }
    const score = (contact: Contact) => {
        const domain = contact.email.split("@")[1] ?? "";
        const own = companyDomain ? sameDomain(domain, companyDomain) : false;
        const mailbox = hiringMailbox.test(contact.email.split("@")[0]);
        return (contact.type === "hiring" ? 0 : 10) + (own ? 0 : recruitingInbox.test(domain) ? 1 : 2) + (mailbox ? 0 : 3);
    };
    return [...unique.values()].sort((a, b) => score(a) - score(b));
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
    return stems.flatMap((stem) => [".com", ".in", ".io", ".ai", ".co", ".net"].map((ending) => `https://${stem}${ending}`));
};

/** A guessed domain counts only if the page itself names the company and is not a parked domain. */
export const titleNamesCompany = (company: string, title: string) => {
    if (/for sale|buy this domain|domain (?:is )?parked|parking|coming soon/i.test(title)) return false;
    // The whole name must appear, so "Cypress Group" does not match a page titled just "Cypress".
    const tokens = nameWords(company);
    if (!tokens.length) return false;
    const words = title.toLowerCase().split(/[^a-z0-9]+/);
    const joined = tokens.join("");
    // "The Rapid Hire" in a title names TheRapidHire; only for longer names, which rarely occur by chance.
    const runTogether = joined.length >= 8 && title.toLowerCase().replace(/[^a-z0-9]/g, "").includes(joined);
    return tokens.every((token) => words.includes(token)) || words.includes(joined) || runTogether;
};

/** True when the host spells the company's whole name, as therapidhire.com does for TheRapidHire. Short names are often someone else's domain. */
export const hostSpellsCompany = (company: string, host: string) => {
    const label = host.toLowerCase().replace(/^www\./, "").split(".")[0];
    const name = company.toLowerCase().replace(/\b(?:pvt|private|ltd|limited|llp|llc|inc|corp|corporation)\b\.?/g, "").replace(/[^a-z0-9]/g, "");
    return name.length >= 8 && label === name;
};
