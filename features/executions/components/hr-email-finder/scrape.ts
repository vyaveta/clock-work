import "server-only";

import * as cheerio from "cheerio";
import { lookup } from "node:dns/promises";
import { BlockList } from "node:net";
import {
  baseDomain, classifyEmail, companyTokens, guessDomains, hostSpellsCompany, isUnnamedCompany, pageNamesCompany, pickSitemapPages, rankContacts, titleNamesCompany, type Contact,
} from "./contacts";

const userAgent = "Mozilla/5.0 (compatible; ClockworkPublicContactFinder/1.2)";

// Company websites can come from a user's sheet, so never fetch hosts that resolve to private networks.
const privateRanges = new BlockList();
for (const [network, prefix] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16]] as const) {
  privateRanges.addSubnet(network, prefix);
}
privateRanges.addAddress("::1", "ipv6");
privateRanges.addSubnet("fc00::", 7, "ipv6");
privateRanges.addSubnet("fe80::", 10, "ipv6");

async function assertPublicHost(host: string) {
  const addresses = await lookup(host, { all: true });
  if (addresses.some(({ address, family }) => privateRanges.check(address, family === 6 ? "ipv6" : "ipv4"))) {
    throw new Error("The website resolves to a private address");
  }
}

const jobBoards = ["linkedin.com", "indeed.com", "naukri.com", "internshala.com", "shine.com", "remotive.com", "remoteok.com", "jobicy.com"];
const searchEngines = ["duckduckgo.com", "bing.com"];
// Sites that are never a company's own website.
const blockedHosts = [
  ...searchEngines, ...jobBoards, "google.com",
  "glassdoor.com", "glassdoor.co.in", "foundit.in", "monsterindia.com", "timesjobs.com", "apna.co", "cutshort.io", "instahyre.com", "hirist.tech", "iimjobs.com",
  "facebook.com", "instagram.com", "youtube.com", "x.com", "twitter.com", "whatsapp.com", "t.me", "apple.com", "medium.com", "github.com", "linktr.ee", "bit.ly",
  "wikipedia.org", "crunchbase.com", "dnb.com", "globallinker.com", "ambitionbox.com", "justdial.com", "indiamart.com", "zaubacorp.com", "tofler.in", "wellfound.com", "zoominfo.com", "rocketreach.co",
];

// Recruiting systems that host a company's careers page.
const careerPlatforms = [
  "greenhouse.io", "lever.co", "ashbyhq.com", "workable.com", "bamboohr.com", "smartrecruiters.com", "personio.de", "personio.com",
  "jobvite.com", "teamtailor.com", "applytojob.com", "recruitee.com", "breezy.hr", "zohorecruit.com", "zohorecruit.in", "zohorecruit.eu",
  "keka.com", "darwinbox.in", "darwinbox.com", "freshteam.com", "myworkdayjobs.com", "icims.com",
];

const onHost = (host: string, domains: string[]) => domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
const isCareerPlatform = (host: string) => onHost(host.toLowerCase(), careerPlatforms);

const recruitingContext = /\b(?:human\s*resources?|\bhr\b|recruit(?:er|ment|ing)|talent(?:\s+acquisition|\s+team)?|hiring|people\s+(?:team|ops)|career(?:s)?|job\s+application|send\s+(?:your\s+)?(?:resume|cv)|share\s+(?:your\s+)?(?:resume|cv|profile)|apply\s+(?:here|to|for|at)|application\s+questions?|openings?|vacanc(?:y|ies))\b/i;
const emailPattern = /[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}/gi;

type UrlOptions = { searchEngine?: boolean; jobBoard?: boolean };

function safePublicUrl(value: string, base?: string | URL, options: UrlOptions = {}): URL | undefined {
  try {
    const url = new URL(value, base);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (!(url.protocol === "http:" || url.protocol === "https:") || url.username || url.password) return undefined;
    if (!host.includes(".") || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return undefined;
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":")) return undefined;
    if (options.jobBoard && onHost(host, jobBoards)) return url;
    if (options.searchEngine && onHost(host, searchEngines)) return url;
    return onHost(host, blockedHosts) ? undefined : url;
  } catch {
    return undefined;
  }
}

/** A link that can be a company's own website: public, not a job board, social network or recruiting system. */
function websiteOrigin(value: string, base?: string | URL) {
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith("/") ? value : `https://${value}`;
  const url = safePublicUrl(withScheme, base);
  return url && !isCareerPlatform(url.hostname) ? url.origin : undefined;
}

/** linkedin.com/company/<name> links, without tracking parameters. */
function linkedInCompanyPage(value: string, base?: string | URL) {
  try {
    const url = new URL(value, base);
    const name = url.pathname.match(/^\/company\/([^/?#]+)/)?.[1];
    return /(?:^|\.)linkedin\.com$/i.test(url.hostname) && name ? `https://${url.hostname}/company/${name}` : undefined;
  } catch {
    return undefined;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Sites that limit how often they may be asked, and the gap kept between requests to each.
const pacing: Array<[RegExp, number]> = [[/(?:^|\.)linkedin\.com$/i, 3_000], [/(?:^|\.)duckduckgo\.com$/i, 2_500], [/(?:^|\.)bing\.com$/i, 1_500]];
const nextTurn = new Map<string, number>();

/** Waits until the host may be asked again. Returns false for hosts without a limit. */
async function waitTurn(host: string) {
  const rule = pacing.find(([pattern]) => pattern.test(host));
  if (!rule) return false;
  const key = rule[0].source;
  const now = Date.now();
  const turn = Math.max(now, nextTurn.get(key) ?? 0);
  nextTurn.set(key, turn + rule[1]);
  if (turn > now) await sleep(turn - now);
  return true;
}

type HtmlPage = { url: URL; html: string };

/** A fetch failure in plain words. */
function describeError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (/timeout|aborted/i.test(message)) return "no answer in 10 seconds";
  if (/ENOTFOUND|EAI_AGAIN/i.test(message) || /ENOTFOUND/.test(String((error as { cause?: unknown })?.cause))) return "the address does not exist";
  if (/fetch failed/i.test(message)) return "the connection failed";
  if (/HTTP (?:429|999)\b/.test(message)) return "too many requests, try again later";
  if (/HTTP 403\b/.test(message)) return "it refuses automated requests";
  return message;
}
type FetchOptions = UrlOptions & { xml?: boolean };

async function fetchPublicHtml(value: string, options: FetchOptions = {}): Promise<HtmlPage> {
  const initialUrl = safePublicUrl(value, undefined, options);
  if (!initialUrl) throw new Error("The URL is not a supported public website");
  let current: URL = initialUrl;
  let retries = 0;

  for (let redirects = 0; redirects <= 4;) {
    await assertPublicHost(current.hostname);
    const paced = await waitTurn(current.hostname);
    const response = await fetch(current, {
      redirect: "manual",
      headers: {
        "user-agent": userAgent,
        accept: options.xml ? "application/xml,text/xml,application/rss+xml,text/html;q=0.8" : "text/html,application/xhtml+xml",
        "accept-language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(10_000),
    });

    // Sites that limit request rates answer 429 (LinkedIn also 999); wait as asked, then try again.
    if ((response.status === 429 || response.status === 999) && paced && retries < 2) {
      retries += 1;
      const asked = Number(response.headers.get("retry-after"));
      await sleep(Math.min(20, Number.isFinite(asked) && asked > 0 ? asked : 6 * retries) * 1000);
      continue;
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      const next = location ? safePublicUrl(location, current, options) : undefined;
      if (!next) throw new Error("The website redirected to an unsupported address");
      current = next;
      redirects += 1;
      continue;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType && !contentType.includes("text/html") && !contentType.includes("application/xhtml+xml") && !(options.xml && /xml|text\/plain/.test(contentType))) {
      throw new Error("The page did not return HTML");
    }
    return { url: current, html: (await response.text()).slice(0, 2_000_000) };
  }

  throw new Error("Website redirected too many times");
}

function decodeCloudflareEmail(encoded: string): string | undefined {
  if (!/^[a-f\d]+$/i.test(encoded) || encoded.length < 4 || encoded.length % 2 !== 0) return undefined;
  const bytes = encoded.match(/.{2}/g)?.map((byte) => Number.parseInt(byte, 16));
  if (!bytes?.length) return undefined;
  const key = bytes[0];
  return bytes.slice(1).map((byte) => String.fromCharCode(byte ^ key)).join("");
}

function decodeObfuscatedEmails(value: string) {
  return value
    .replace(/&#x0*40;|&#0*64;|&commat;/gi, "@")
    .replace(/&#x0*2e;|&#0*46;|&period;/gi, ".")
    .replace(/\s*(?:\[at\]|\(at\)|\{at\})\s*/gi, "@")
    .replace(/\s*(?:\[dot\]|\(dot\)|\{dot\})\s*/gi, ".")
    // "hr at acme dot com", but not ordinary sentences such as "join us at acme.com".
    .replace(/\b([a-z0-9._%+-]+)\s+at\s+([a-z0-9-]+(?:\s+dot\s+[a-z0-9-]+)+)\b/gi, (_, user: string, rest: string) => `${user}@${rest.replace(/\s+dot\s+/gi, ".")}`);
}

function cleanEmail(value: string) {
  return value
    // "careers@acme.comApply now": a capital letter after the ending starts the next word.
    .replace(/(\.[a-z]{2,})[A-Z][A-Za-z]*$/, "$1")
    .toLowerCase()
    .replace(/^[<([{]+|[>\])},;:.]+$/g, "");
}

type DomNode = { type?: unknown; data?: unknown; children?: unknown };

/** Text in document order with a space between elements, so neighbouring words do not run into an address. */
function spacedText(roots: unknown[]) {
  const parts: string[] = [];
  const walk = (node: DomNode) => {
    if (node.type === "text" && typeof node.data === "string") parts.push(node.data);
    else if (Array.isArray(node.children)) for (const child of node.children) walk(child as DomNode);
  };
  for (const root of roots) walk(root as DomNode);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

const pageText = ($: cheerio.CheerioAPI) => spacedText($("body").toArray());

/** Addresses in plain text. With company domains known, only that company's addresses and recruiting inboxes count. */
function contactsInText(text: string, source: string, companyDomains: string[] = []): Contact[] {
  const decoded = decodeObfuscatedEmails(text);
  const accepted = [...decoded.matchAll(emailPattern)].flatMap((match): Contact[] => {
    const email = cleanEmail(match[0]);
    const emailDomain = email.split("@")[1] ?? "";
    if (!emailDomain || onHost(emailDomain, blockedHosts)) return [];
    const start = Math.max(0, (match.index ?? 0) - 180);
    const context = decoded.slice(start, (match.index ?? 0) + email.length + 180);
    const type = classifyEmail(email, { recruitingContext: recruitingContext.test(context), companyDomains });
    return type ? [{ email, type, source }] : [];
  });
  return rankContacts(accepted);
}

/** Addresses on a page: its text, mailto links, structured data and Cloudflare-protected addresses. */
function extractContacts(html: string, source: string, companyDomains: string[] = []): Contact[] {
  const $ = cheerio.load(html);
  const evidence: string[] = [pageText($)];
  $("script[type='application/ld+json']").each((_, script) => {
    evidence.push($(script).text());
  });
  $("[itemprop='email'], meta[name*='email' i], meta[property*='email' i]").each((_, element) => {
    evidence.push($(element).attr("content") ?? $(element).text());
  });
  $("a[href^='mailto:' i]").each((_, anchor) => {
    let href = $(anchor).attr("href") ?? "";
    try { href = decodeURIComponent(href); } catch { /* Keep the original mailto value. */ }
    href = href.replace(/^mailto:/i, "").split(/[?;]/)[0];
    evidence.push(`${href} ${$(anchor).text()} ${$(anchor).parent().text()}`);
  });
  $("[data-cfemail]").each((_, element) => {
    const email = decodeCloudflareEmail($(element).attr("data-cfemail") ?? "");
    if (email) evidence.push(`${email} ${$(element).parent().text()}`);
  });

  return contactsInText(evidence.join(" "), source, companyDomains);
}

/** Details published in the job post itself: the description, the employer's website and its LinkedIn page. */
function readJobPosting(html: string, pageUrl: URL) {
  const $ = cheerio.load(html);
  let description = spacedText($(".show-more-less-html__markup, #jobDescriptionText, .job-desc, .internship_details").toArray());
  let website: string | undefined;
  let profile: string | undefined;
  const consider = (value: unknown) => {
    if (typeof value !== "string" || !value.trim()) return;
    const linkedIn = linkedInCompanyPage(value, pageUrl);
    if (linkedIn) profile ??= linkedIn;
    else website ??= websiteOrigin(value, pageUrl);
  };
  $("script[type='application/ld+json']").each((_, script) => {
    try {
      for (const entry of [JSON.parse($(script).text())].flat()) {
        if (entry?.["@type"] !== "JobPosting") continue;
        description += ` ${pageText(cheerio.load(String(entry.description ?? "")))}`;
        [entry.hiringOrganization?.url, entry.hiringOrganization?.sameAs].flat().forEach(consider);
      }
    } catch {
      // Ignore malformed structured data.
    }
  });
  // LinkedIn links the employer's page; Internshala and others link its website.
  $("a.topcard__org-name-link, .website_link a").each((_, anchor) => consider($(anchor).attr("href")));
  $("a[href]")
    .filter((_, anchor) => /^(?:company\s+|official\s+)?website$|^visit\s+(?:our\s+|the\s+)?website$/i.test($(anchor).text().trim()))
    .each((_, anchor) => consider($(anchor).attr("href")));
  return { description, website, profile };
}

/** The website a company lists on its public LinkedIn page. */
async function websiteFromLinkedIn(profile: string) {
  const page = await fetchPublicHtml(profile, { jobBoard: true });
  const $ = cheerio.load(page.html);
  const listed: string[] = [];
  $("script[type='application/ld+json']").each((_, script) => {
    try {
      const parsed = JSON.parse($(script).text());
      for (const entry of [parsed?.["@graph"] ?? parsed].flat()) {
        if (entry?.["@type"] !== "Organization") continue;
        listed.push(...[entry.sameAs, entry.url].flat().filter((value): value is string => typeof value === "string"));
      }
    } catch {
      // Ignore malformed structured data.
    }
  });
  const about = $("a[data-tracking-control-name='about_website']").attr("href");
  if (about) {
    try {
      listed.push(new URL(about, page.url).searchParams.get("url") ?? about);
    } catch {
      // Ignore a malformed link.
    }
  }
  for (const value of listed) {
    const origin = websiteOrigin(value, page.url);
    if (origin) return origin;
  }
  return undefined;
}

const careerHint = /career|job|recruit|hiring|talent|join|work-?with-?us|vacanc|opening|human-?resource|\bhr\b|apply/i;
const contactHint = /contact|reach-?us|get-?in-?touch|enquir/i;
const aboutHint = /about|team|people|company|privacy|legal|imprint|impressum/i;
const fileLink = /\.(?:pdf|docx?|xlsx?|pptx?|zip|jpe?g|png|gif|svg|webp|mp4|mp3)$/i;

type PageLink = { url: string; rank: number };

const linkRank = (hint: string, platform: boolean) =>
  platform || careerHint.test(hint) ? 0 : contactHint.test(hint) ? 1 : aboutHint.test(hint) ? 2 : -1;

/** Links worth checking for addresses: careers, contact and about pages on the company's domain or its recruiting system. */
function recruitingLinks(html: string, pageUrl: URL, companyDomain: string): PageLink[] {
  const $ = cheerio.load(html);
  const links: PageLink[] = [];
  $("a[href]").each((_, anchor) => {
    const target = safePublicUrl($(anchor).attr("href") ?? "", pageUrl);
    if (!target || fileLink.test(target.pathname)) return;
    const host = target.hostname.toLowerCase();
    const platform = isCareerPlatform(host);
    if (!platform && baseDomain(host) !== companyDomain) return;
    const subdomain = platform ? "" : host.slice(0, -companyDomain.length);
    const rank = linkRank(`${subdomain} ${target.pathname} ${$(anchor).text()}`, platform);
    if (rank < 0) return;
    target.hash = "";
    if (!platform) target.search = "";
    links.push({ url: target.toString(), rank });
  });
  return links;
}

const commonPaths = ["/careers", "/career", "/jobs", "/join-us", "/contact", "/contact-us", "/contact.html", "/contact-us.html", "/about", "/about-us", "/privacy-policy"];

/** False for the empty shell a site built in the browser sends: no visible text and almost no links. */
function hasReadableContent(html: string) {
  const body = cheerio.load(html)("body");
  body.find("script, style, noscript, template, iframe, svg").remove();
  return body.text().replace(/\s+/g, "").length >= 40 || body.find("a[href]").length >= 3;
}

async function scanSite(homepage: HtmlPage, deadline: number) {
  const companyDomain = baseDomain(homepage.url.hostname);
  const domains = [companyDomain];
  const contacts = extractContacts(homepage.html, homepage.url.toString(), domains);
  // Such a site sends the same shell for every address, so its other pages are not worth fetching.
  if (!hasReadableContent(homepage.html)) return { contacts, pagesScanned: 1, browserOnly: true };
  const seen = new Set<string>([homepage.url.toString(), homepage.url.origin, `${homepage.url.origin}/`]);
  const queue: PageLink[] = [];
  // Links found on the site come before guessed paths of the same kind.
  const enqueue = (links: PageLink[], guessed = false) => {
    for (const link of links) {
      if (seen.has(link.url)) continue;
      seen.add(link.url);
      queue.push({ url: link.url, rank: link.rank * 2 + (guessed ? 1 : 0) });
    }
    queue.sort((a, b) => a.rank - b.rank);
  };

  enqueue(recruitingLinks(homepage.html, homepage.url, companyDomain));
  try {
    const sitemap = await fetchPublicHtml(new URL("/sitemap.xml", homepage.url).toString(), { xml: true });
    enqueue(pickSitemapPages(sitemap.html, homepage.url.hostname).map((url) => ({ url, rank: linkRank(url, false) })).filter((link) => link.rank >= 0));
  } catch {
    // Many sites have no sitemap.
  }
  enqueue(commonPaths.map((path) => ({ url: new URL(path, homepage.url.origin).toString(), rank: linkRank(path, false) })), true);

  let pagesScanned = 1;
  let fetched = 0;
  // Small batches keep the load on one site low.
  while (queue.length && fetched < 20 && Date.now() < deadline) {
    const batch = queue.splice(0, 4);
    fetched += batch.length;
    const pages = await Promise.allSettled(batch.map((link) => fetchPublicHtml(link.url)));
    for (const [index, page] of pages.entries()) {
      if (page.status !== "fulfilled") continue;
      pagesScanned += 1;
      contacts.push(...extractContacts(page.value.html, page.value.url.toString(), domains));
      // A careers page often leads on to the recruiting system that lists the openings.
      if (batch[index].rank <= 1) enqueue(recruitingLinks(page.value.html, page.value.url, companyDomain).filter((link) => link.rank === 0));
    }
    if (contacts.some((contact) => contact.type === "hiring")) break;
  }
  return { contacts, pagesScanned, browserOnly: false };
}

type SearchResult = { url: string; text: string };

// A search engine that showed a challenge page is left alone for a while.
const searchPausedUntil = new Map<string, number>();
const challenge = /anomaly|captcha|unusual traffic|are you a robot|verify you are human/i;

/**
 * Results from DuckDuckGo's HTML page and Bing's RSS feed, whichever answer.
 * Bing's feed returns unrelated pages for anything but a quoted name, so it gets its own query, or none.
 */
async function searchWeb(queries: { duckduckgo: string; bing?: string }): Promise<SearchResult[]> {
  const ddg = new URL("https://html.duckduckgo.com/html/");
  ddg.searchParams.set("q", queries.duckduckgo);
  const engines = [{ name: "duckduckgo", url: ddg, xml: false }];
  if (queries.bing) {
    const bing = new URL("https://www.bing.com/search");
    bing.searchParams.set("format", "rss");
    bing.searchParams.set("q", queries.bing);
    engines.push({ name: "bing", url: bing, xml: true });
  }
  const available = engines.filter((engine) => (searchPausedUntil.get(engine.name) ?? 0) < Date.now());

  const pages = await Promise.allSettled(available.map((engine) => fetchPublicHtml(engine.url.toString(), { searchEngine: true, xml: engine.xml })));
  const results: SearchResult[] = [];
  for (const [index, page] of pages.entries()) {
    const engine = available[index];
    if (page.status !== "fulfilled" || challenge.test(page.value.html.slice(0, 20_000))) {
      if (page.status === "fulfilled" || /HTTP (?:403|429)/.test(String(page.reason))) searchPausedUntil.set(engine.name, Date.now() + 10 * 60_000);
      continue;
    }
    if (engine.xml) {
      const $ = cheerio.load(page.value.html, { xml: true });
      $("item").each((_, item) => {
        results.push({ url: $(item).find("link").text().trim(), text: `${$(item).find("title").text()} ${$(item).find("description").text()}` });
      });
    } else {
      const $ = cheerio.load(page.value.html);
      $(".result").each((_, result) => {
        const href = $(result).find("a.result__a").attr("href");
        if (!href) return;
        try {
          const linked = new URL(href, page.value.url);
          const target = linked.hostname.endsWith("duckduckgo.com") ? linked.searchParams.get("uddg") : linked.toString();
          if (target) results.push({ url: target, text: $(result).text().replace(/\s+/g, " ") });
        } catch {
          // Skip a malformed result link.
        }
      });
    }
  }
  return results;
}

async function searchCompanyWebsites(company: string, location: string): Promise<string[]> {
  const place = /remote|work from home|anywhere|not listed/i.test(location) ? "" : location.split(",")[0].trim();
  const results = await searchWeb({ duckduckgo: `"${company}" ${place} official website`.replace(/\s+/g, " "), bing: `"${company}"` });
  const companyWords = company.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2);
  const distinctive = companyTokens(company);
  const candidates: Array<{ url: string; score: number }> = [];
  for (const result of results) {
    const origin = websiteOrigin(result.url);
    if (!origin) continue;
    const text = `${new URL(origin).hostname} ${result.text}`.toLowerCase();
    // Skip results that never mention the company, which engines return when they limit automated searches.
    if (!distinctive.some((word) => text.includes(word))) continue;
    const score = companyWords.filter((word) => text.includes(word)).length * 3 + (/official|company|website/i.test(text) ? 2 : 0);
    const existing = candidates.find((candidate) => candidate.url === origin);
    if (existing) existing.score = Math.max(existing.score, score);
    else candidates.push({ url: origin, score });
  }
  return candidates.sort((a, b) => b.score - a.score).map((candidate) => candidate.url).slice(0, 4);
}

/** Hiring addresses on the company's domain that search engines have seen, for example in job ads elsewhere. */
async function searchIndexedContacts(company: string, domain: string) {
  // Bing's feed cannot search for addresses, so this asks DuckDuckGo only.
  const results = await searchWeb({ duckduckgo: `"@${domain}" "${company}" (hr OR careers OR recruitment OR resume OR jobs)` });
  return results.flatMap((result) => contactsInText(result.text, result.url, [domain]).filter((contact) => {
    const emailDomain = contact.email.split("@")[1] ?? "";
    return contact.type === "hiring" && (emailDomain === domain || emailDomain.endsWith(`.${domain}`));
  }));
}

type WikidataSearch = { search?: Array<{ id: string; label?: string; description?: string }> };
type WikidataEntities = { entities?: Record<string, { claims?: { P856?: Array<{ mainsnak?: { datavalue?: { value?: unknown } } }> } }> };

// Entries described as businesses, so a band or a river with the same name is skipped.
const businessEntry = /compan|business|corporat|enterprise|firm|startup|organi[sz]ation|provider|manufacturer|bank|agency|consult|developer|publisher|retailer|brand|conglomerate|subsidiary|software|services/i;

async function fetchJson<T>(url: URL): Promise<T> {
  const response = await fetch(url, { headers: { "user-agent": userAgent, accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return await response.json() as T;
}

/** Official websites Wikidata records for businesses with this name. Larger employers are listed; search engines often are not available. */
async function websitesFromWikidata(company: string): Promise<string[]> {
  const api = "https://www.wikidata.org/w/api.php";
  const search = new URL(api);
  for (const [key, value] of Object.entries({ action: "wbsearchentities", search: company, language: "en", type: "item", limit: "5", format: "json" })) {
    search.searchParams.set(key, value);
  }
  const matches = ((await fetchJson<WikidataSearch>(search)).search ?? [])
    .filter((entry) => titleNamesCompany(company, entry.label ?? "") && businessEntry.test(entry.description ?? ""));
  if (!matches.length) return [];
  const details = new URL(api);
  for (const [key, value] of Object.entries({ action: "wbgetentities", ids: matches.map((entry) => entry.id).join("|"), props: "claims", format: "json" })) {
    details.searchParams.set(key, value);
  }
  const entities = (await fetchJson<WikidataEntities>(details)).entities ?? {};
  return matches
    .flatMap((entry) => (entities[entry.id]?.claims?.P856 ?? []).map((claim) => claim.mainsnak?.datavalue?.value))
    .filter((value): value is string => typeof value === "string")
    .slice(0, 2);
}

export type HrEmailSearch = {
  companyWebsite?: string;
  contacts: Contact[];
  hrEmails: string[];
  generalEmails: string[];
  pagesScanned: number;
  /** What was checked and what came of it, in a sentence. */
  note: string;
  error?: string;
};

export async function findCompanyHrEmails(input: {
  company: string;
  location: string;
  companyWebsite?: string;
  jobUrl?: string;
  description?: string;
}): Promise<HrEmailSearch> {
  // One company should not hold up the rest of the run.
  const deadline = Date.now() + 90_000;
  const contacts: Contact[] = [];
  let pagesScanned = 0;
  let lastError: string | undefined;
  let postingError: string | undefined;
  const saved = input.companyWebsite?.trim() ?? "";
  let profile = saved ? linkedInCompanyPage(saved) : undefined;
  const provided = saved && !profile ? websiteOrigin(saved) : undefined;
  let fromPosting: string | undefined;

  // 1. The job post itself.
  if (input.description) contacts.push(...extractContacts(`<body>${input.description}</body>`, input.jobUrl ?? "job description"));
  const jobPage = input.jobUrl ? safePublicUrl(input.jobUrl, undefined, { jobBoard: true }) : undefined;
  if (jobPage) {
    try {
      const page = await fetchPublicHtml(jobPage.toString(), { jobBoard: true });
      pagesScanned += 1;
      const posting = readJobPosting(page.html, page.url);
      fromPosting = posting.website;
      profile ??= posting.profile;
      // Only the posting's own text: the rest of a job board page is not about this employer.
      contacts.push(...contactsInText(posting.description, page.url.toString()));
    } catch (error) {
      // Job boards often refuse automated requests; continue with the employer site.
      postingError = `Could not read the job post (${describeError(error)})`;
    }
  }

  // 2. The employer's website. Saved and listed links are trusted; guesses and search results must name the company.
  let website: string | undefined;
  // A listed website that could not be read is still worth keeping for the user.
  let listedWebsite: string | undefined;
  let browserOnly = false;
  const tried = new Set<string>();
  const visit = async (candidate: string | undefined, trust: "link" | "search" | "guess") => {
    const origin = candidate ? safePublicUrl(candidate)?.origin : undefined;
    if (!origin || tried.has(origin) || Date.now() > deadline) return false;
    tried.add(origin);
    try {
      const homepage = await fetchPublicHtml(origin);
      const $ = cheerio.load(homepage.html);
      const title = `${$("title").first().text()} ${$("meta[property='og:site_name']").attr("content") ?? ""}`;
      if (trust === "search" && !pageNamesCompany(input.company, homepage.url.hostname, `${title} ${pageText($)}`)) return false;
      // An untitled page counts only on a domain that spells the company's whole name.
      if (trust === "guess" && !titleNamesCompany(input.company, title) && !(!title.trim() && hostSpellsCompany(input.company, homepage.url.hostname))) return false;
      website = homepage.url.origin;
      const scan = await scanSite(homepage, deadline);
      contacts.push(...scan.contacts);
      pagesScanned += scan.pagesScanned;
      browserOnly = scan.browserOnly;
      return true;
    } catch (error) {
      if (trust === "link") {
        listedWebsite ??= origin;
        lastError = `Could not read ${new URL(origin).hostname.replace(/^www./, "")} (${describeError(error)})`;
      }
      return false;
    }
  };

  const unnamed = isUnnamedCompany(input.company);
  if (!await visit(provided, "link") && !await visit(fromPosting, "link") && profile && Date.now() < deadline) {
    try {
      await visit(await websiteFromLinkedIn(profile), "link");
    } catch (error) {
      // LinkedIn may refuse the request; guesses and search follow.
      lastError ??= `Could not read the company's LinkedIn page (${describeError(error)})`;
    }
  }
  if (!website && !unnamed && Date.now() < deadline) {
    for (const listed of await websitesFromWikidata(input.company).catch(() => [] as string[])) {
      if (await visit(listed, "search")) break;
    }
  }
  if (!website && !unnamed) {
    for (const guess of guessDomains(input.company)) {
      if (await visit(guess, "guess")) break;
    }
  }
  if (!website && !unnamed && Date.now() < deadline) {
    const results = await searchCompanyWebsites(input.company, input.location).catch(() => [] as string[]);
    if (!results.length) lastError ??= "Search engines gave no results; they may be limiting automated searches";
    for (const result of results) {
      if (await visit(result, "search")) break;
    }
  }

  const companyDomain = website ? baseDomain(new URL(website).hostname) : undefined;
  const companyWebsite = website ?? listedWebsite;
  // 3. Search snippets, only when the site publishes no hiring address.
  if (companyDomain && !contacts.some((contact) => contact.type === "hiring") && Date.now() < deadline) {
    contacts.push(...await searchIndexedContacts(input.company, companyDomain).catch(() => [] as Contact[]));
  }

  const ranked = rankContacts(contacts, companyDomain);
  const hrEmails = ranked.filter((contact) => contact.type === "hiring").map((contact) => contact.email);
  const generalEmails = ranked.filter((contact) => contact.type === "general").map((contact) => contact.email);
  const sourceHost = (source: string) => {
    try { return new URL(source).hostname.replace(/^www\./, ""); } catch { return source; }
  };
  const note = hrEmails.length ? `Found on ${sourceHost(ranked[0].source)}`
    : generalEmails.length ? `Only a general inbox is published on ${companyDomain ?? sourceHost(ranked[0].source)}`
      : companyDomain && browserOnly ? `Could not read ${companyDomain}: it shows its pages only in a browser`
        : companyDomain ? `No email published on ${companyDomain} (${pagesScanned} page${pagesScanned === 1 ? "" : "s"} checked)`
        : unnamed ? "The listing does not name the company"
          : lastError ?? postingError ?? "Company website not found";

  return {
    companyWebsite,
    contacts: ranked,
    // Kept for callers that email automatically: hiring addresses only.
    hrEmails,
    generalEmails,
    pagesScanned,
    note,
    error: ranked.length || companyWebsite ? undefined : note,
  };
}
