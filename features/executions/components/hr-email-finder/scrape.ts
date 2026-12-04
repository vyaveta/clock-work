import "server-only";

import * as cheerio from "cheerio";
import { lookup } from "node:dns/promises";
import { BlockList } from "node:net";
import { classifyEmail, guessDomains, looksLikeCompanySite, titleNamesCompany, pickSitemapPages, rankContacts, type Contact } from "./contacts";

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

const blockedHosts = [
  "duckduckgo.com", "google.com", "bing.com", "linkedin.com", "indeed.com", "naukri.com", "internshala.com", "shine.com", "remotive.com", "remoteok.com", "jobicy.com",
  "glassdoor.com", "facebook.com", "instagram.com", "youtube.com", "x.com", "twitter.com",
  "wikipedia.org", "crunchbase.com", "dnb.com", "globallinker.com", "ambitionbox.com", "justdial.com", "indiamart.com", "zaubacorp.com", "tofler.in", "wellfound.com", "zoominfo.com", "rocketreach.co",
];

const careerPlatforms = [
  "greenhouse.io", "lever.co", "ashbyhq.com", "workable.com", "bamboohr.com",
  "smartrecruiters.com", "personio.com", "jobvite.com", "teamtailor.com", "applytojob.com",
];

const recruitingContext = /\b(?:human\s*resources?|\bhr\b|recruit(?:er|ment|ing)|talent(?:\s+acquisition|\s+team)?|hiring|people\s+(?:team|ops)|career(?:s)?|job\s+application|send\s+(?:your\s+)?(?:resume|cv)|apply\s+(?:here|to|for)|application\s+questions?)\b/i;
const emailPattern = /[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;

function isBlockedHost(host: string, allowSearchEngine = false) {
  return blockedHosts.some((blocked) => {
    if (allowSearchEngine && ["duckduckgo.com", "bing.com"].includes(blocked)) return false;
    return host === blocked || host.endsWith(`.${blocked}`);
  });
}

function safePublicUrl(value: string, base?: string, allowSearchEngine = false, allowJobBoard = false): URL | undefined {
  try {
    const url = new URL(value, base);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (!(url.protocol === "http:" || url.protocol === "https:") || url.username || url.password) return undefined;
    if (!host.includes(".") || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return undefined;
    const isJobBoard = ["linkedin.com", "indeed.com", "naukri.com", "internshala.com", "shine.com", "remotive.com", "remoteok.com", "jobicy.com"].some((board) => host === board || host.endsWith(`.${board}`));
    if (isBlockedHost(host, allowSearchEngine) && !(allowJobBoard && isJobBoard)) return undefined;
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":")) return undefined;
    return url;
  } catch {
    return undefined;
  }
}

type HtmlPage = { url: URL; html: string };

async function fetchPublicHtml(value: string, allowSearchEngine = false, allowJobBoard = false, allowXml = false): Promise<HtmlPage> {
  const initialUrl = safePublicUrl(value, undefined, allowSearchEngine, allowJobBoard);
  if (!initialUrl) throw new Error("The URL is not a supported public website");
  let current: URL = initialUrl;

  for (let redirectCount = 0; redirectCount <= 4; redirectCount += 1) {
    await assertPublicHost(current.hostname);
    const response = await fetch(current, {
      redirect: "manual",
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; ClockworkPublicContactFinder/1.1)",
        accept: "text/html,application/xhtml+xml",
        "accept-language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(8_000),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      const next = location ? safePublicUrl(location, current.toString(), allowSearchEngine, allowJobBoard) : undefined;
      if (!next) throw new Error("The website redirected to an unsupported address");
      current = next;
      continue;
    }
    if (!response.ok) throw new Error(`Website returned HTTP ${response.status}`);
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType && !contentType.includes("text/html") && !contentType.includes("application/xhtml+xml") && !(allowXml && /xml|text\/plain/.test(contentType))) {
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
    .replace(/\s*(?:\[at\]|\(at\)|\s+at\s+)\s*/gi, "@")
    .replace(/\s*(?:\[dot\]|\(dot\)|\s+dot\s+)\s*/gi, ".")
    .replace(/\s+\(at\)\s+/gi, "@");
}

function cleanEmail(value: string) {
  return value.toLowerCase().replace(/^[<([{]+|[>\])},;:.]+$/g, "");
}

function extractContacts(html: string, source: string, siteHost?: string): Contact[] {
  const $ = cheerio.load(html);
  const evidence: string[] = [];
  const visibleText = $("body").text().replace(/\s+/g, " ");
  evidence.push(visibleText);
  $("script[type='application/ld+json']").each((_, script) => {
    evidence.push($(script).text());
  });
  $("[itemprop='email'], meta[name*='email' i], meta[property*='email' i]").each((_, element) => {
    evidence.push($(element).attr("content") ?? $(element).text());
  });

  $("a[href^='mailto:']").each((_, anchor) => {
    let href = $(anchor).attr("href") ?? "";
    try { href = decodeURIComponent(href); } catch { /* Keep the original mailto value. */ }
    href = href.replace(/^mailto:/i, "").split(/[?;]/)[0];
    evidence.push(`${href} ${$(anchor).text()} ${$(anchor).parent().text()}`);
  });

  $("[data-cfemail]").each((_, element) => {
    const email = decodeCloudflareEmail($(element).attr("data-cfemail") ?? "");
    if (email) evidence.push(`${email} ${$(element).parent().text()}`);
  });

  const decoded = decodeObfuscatedEmails(evidence.join(" "));
  const emails = [...decoded.matchAll(emailPattern)];
  const accepted = emails.flatMap((match): Contact[] => {
    const email = cleanEmail(match[0]);
    const emailDomain = email.split("@")[1] ?? "";
    const start = Math.max(0, (match.index ?? 0) - 180);
    const end = Math.min(decoded.length, (match.index ?? 0) + email.length + 180);
    const context = decoded.slice(start, end);
    if (!emailDomain || isBlockedHost(emailDomain)) return [];
    const type = classifyEmail(email, { recruitingContext: recruitingContext.test(context), siteHost });
    return type ? [{ email, type, source }] : [];
  });

  return rankContacts(accepted);
}

function isCareerPlatform(host: string) {
  return careerPlatforms.some((platform) => host === platform || host.endsWith(`.${platform}`));
}

function extractSiteCandidates(html: string, baseUrl: URL, company: string): string[] {
  const $ = cheerio.load(html);
  const companyWords = company.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2);
  const candidates: Array<{ url: string; score: number }> = [];

  const addCandidate = (value: string | undefined, hint = "") => {
    if (!value) return;
    const target = safePublicUrl(value, baseUrl.toString());
    if (!target) return;
    const host = target.hostname.toLowerCase().replace(/^www\./, "");
    if (target.origin === baseUrl.origin) return;
    const text = `${host} ${hint}`.toLowerCase();
    const matches = companyWords.filter((word) => text.includes(word)).length;
    const score = matches * 3 + (/company|official|website|employer/i.test(hint) ? 2 : 0);
    const url = target.origin;
    const existing = candidates.find((candidate) => candidate.url === url);
    if (existing) existing.score = Math.max(existing.score, score);
    else candidates.push({ url, score });
  };

  $("script[type='application/ld+json']").each((_, script) => {
    try {
      const parsed = JSON.parse($(script).text()) as unknown;
      const visit = (value: unknown) => {
        if (Array.isArray(value)) return value.forEach(visit);
        if (!value || typeof value !== "object") return;
        const record = value as Record<string, unknown>;
        const org = (record.hiringOrganization ?? record.organization) as Record<string, unknown> | undefined;
        if (org) {
          addCandidate(typeof org.url === "string" ? org.url : undefined, typeof org.name === "string" ? org.name : "company");
          if (Array.isArray(org.sameAs)) org.sameAs.forEach((url) => addCandidate(typeof url === "string" ? url : undefined, "company"));
        }
        if (typeof record.url === "string" && /organization|company/i.test(String(record["@type"]))) addCandidate(record.url, "company official website");
        Object.values(record).forEach(visit);
      };
      visit(parsed);
    } catch {
      // Ignore malformed structured data and continue with public links.
    }
  });

  $("a[href]").each((_, anchor) => {
    const text = $(anchor).text().trim();
    const href = $(anchor).attr("href");
    if (/company|employer|official\s+site|website/i.test(text)) addCandidate(href, text);
  });

  return candidates.sort((a, b) => b.score - a.score).map((candidate) => candidate.url).slice(0, 5);
}

function getRecruitingPages(html: string, baseUrl: URL): string[] {
  const $ = cheerio.load(html);
  const pages: string[] = [];
  $("a[href]").each((_, anchor) => {
    const href = $(anchor).attr("href");
    if (!href) return;
    const target = safePublicUrl(href, baseUrl.toString());
    if (!target) return;
    const host = target.hostname.toLowerCase().replace(/^www\./, "");
    const hint = `${target.pathname} ${$(anchor).text()}`.toLowerCase();
    const relevantPath = /(contact|career|recruit|talent|people|about|team|join|work-with-us|jobs|human-resource|\bhr\b|apply|privacy|legal|imprint)/.test(hint);
    if (!relevantPath || (target.origin !== baseUrl.origin && !isCareerPlatform(host))) return;
    target.hash = "";
    target.search = "";
    if (!pages.includes(target.toString())) pages.push(target.toString());
  });

  const commonPaths = ["/contact", "/contact-us", "/careers", "/career", "/jobs", "/about", "/about-us", "/team", "/privacy-policy", "/privacy"];
  for (const path of commonPaths) {
    const candidate = new URL(path, baseUrl.origin).toString();
    if (!pages.includes(candidate)) pages.push(candidate);
  }
  return pages.slice(0, 14);
}

type SearchCandidate = { url: string; score: number };

async function searchCompanyWebsites(company: string, location: string): Promise<string[]> {
  const query = `"${company}" ${location} official company website`;
  const ddgUrl = new URL("https://html.duckduckgo.com/html/");
  ddgUrl.searchParams.set("q", query);
  const bingUrl = new URL("https://www.bing.com/search");
  bingUrl.searchParams.set("q", query);
  const searchResults = await Promise.allSettled([
    fetchPublicHtml(ddgUrl.toString(), true),
    fetchPublicHtml(bingUrl.toString(), true),
  ]);
  const companyWords = company.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2);
  const candidates: SearchCandidate[] = [];

  for (const result of searchResults) {
    if (result.status !== "fulfilled") continue;
    const { url: searchUrl, html } = result.value;
    const $ = cheerio.load(html);
    const selectors = searchUrl.hostname.includes("duckduckgo")
      ? "a.result__a"
      : "li.b_algo h2 a";
    $(selectors).each((_, anchor) => {
      const href = $(anchor).attr("href");
      if (!href) return;
      let linked: URL;
      try { linked = new URL(href, searchUrl.toString()); } catch { return; }
      if (linked.hostname.endsWith("duckduckgo.com")) {
        const target = linked.searchParams.get("uddg");
        if (!target) return;
        try { linked = new URL(target); } catch { return; }
      }
      const safe = safePublicUrl(linked.toString());
      if (!safe) return;
      const host = safe.hostname.toLowerCase().replace(/^www\./, "");
      const resultText = `${host} ${$(anchor).text()} ${$(anchor).parent().text()}`.toLowerCase();
      const matches = companyWords.filter((word) => resultText.includes(word)).length;
      const score = matches * 3 + (/official|company|website/i.test(resultText) ? 2 : 0);
      const existing = candidates.find((candidate) => candidate.url === safe.origin);
      if (existing) existing.score = Math.max(existing.score, score);
      else candidates.push({ url: safe.origin, score });
    });
  }

  return candidates.sort((a, b) => b.score - a.score).map((candidate) => candidate.url).slice(0, 6);
}

async function searchIndexedContacts(company: string, website?: string) {
  const domain = website ? safePublicUrl(website)?.hostname.replace(/^www\./, "") : undefined;
  if (!domain) return { contacts: [] as Contact[], pagesScanned: 0 };
  const query = `"${company}" "@${domain}" (HR OR recruiter OR careers) email`;
  const ddg = new URL("https://html.duckduckgo.com/html/");
  ddg.searchParams.set("q", query);
  const bing = new URL("https://www.bing.com/search");
  bing.searchParams.set("q", query);
  const pages = await Promise.allSettled([ddg, bing].map((url) => fetchPublicHtml(url.toString(), true)));
  const contacts: Contact[] = [];
  let pagesScanned = 0;

  for (const pageResult of pages) {
    if (pageResult.status !== "fulfilled") continue;
    pagesScanned += 1;
    const { url, html } = pageResult.value;
    const $ = cheerio.load(html);
    $(url.hostname.includes("duckduckgo") ? ".result" : "li.b_algo").each((_, result) => {
      // Only addresses on the company's own domain are trustworthy in a search snippet.
      contacts.push(...extractContacts($.html(result), url.toString()).filter((contact) => contact.email.endsWith(`@${domain}`)));
    });
  }

  return { contacts, pagesScanned };
}

/** Details published in the job post itself: the description and the employer's website. */
function readJobPosting(html: string) {
  const $ = cheerio.load(html);
  let description = $(".show-more-less-html__markup, #jobDescriptionText, .job-desc").text();
  let website: string | undefined;
  $("script[type='application/ld+json']").each((_, script) => {
    try {
      for (const entry of [JSON.parse($(script).text())].flat()) {
        if (entry?.["@type"] !== "JobPosting") continue;
        description += ` ${cheerio.load(String(entry.description ?? "")).text()}`;
        website ??= [entry.hiringOrganization?.sameAs, entry.hiringOrganization?.url].flat()
          .find((value): value is string => typeof value === "string" && !!safePublicUrl(value));
      }
    } catch {
      // Ignore malformed structured data.
    }
  });
  return { description, website };
}

async function scanSite(homepage: HtmlPage) {
  const siteHost = homepage.url.hostname;
  const candidates = getRecruitingPages(homepage.html, homepage.url);
  try {
    const sitemap = await fetchPublicHtml(new URL("/sitemap.xml", homepage.url).toString(), false, false, true);
    for (const page of pickSitemapPages(sitemap.html, siteHost)) if (!candidates.includes(page)) candidates.unshift(page);
  } catch {
    // Many sites have no sitemap.
  }

  const contacts = extractContacts(homepage.html, homepage.url.toString(), siteHost);
  let pagesScanned = 1;
  const queue = candidates.slice(0, 18);
  // Small batches keep the load on one site low.
  for (let start = 0; start < queue.length; start += 4) {
    const pages = await Promise.allSettled(queue.slice(start, start + 4).map((url) => fetchPublicHtml(url)));
    for (const page of pages) {
      if (page.status !== "fulfilled") continue;
      pagesScanned += 1;
      contacts.push(...extractContacts(page.value.html, page.value.url.toString(), siteHost));
    }
    if (contacts.some((contact) => contact.type === "hiring")) break;
  }
  return { contacts, pagesScanned };
}

export async function findCompanyHrEmails(input: {
  company: string;
  location: string;
  companyWebsite?: string;
  jobUrl?: string;
  description?: string;
}) {
  const contacts: Contact[] = [];
  let pagesScanned = 0;
  let lastError: string | undefined;
  const provided = input.companyWebsite ? safePublicUrl(input.companyWebsite) : undefined;
  let fromPosting: string | undefined;

  // 1. The job post itself.
  const jobPage = input.jobUrl ? safePublicUrl(input.jobUrl, undefined, false, true) : undefined;
  if (input.description) contacts.push(...extractContacts(input.description, input.jobUrl ?? "job description"));
  if (jobPage) {
    try {
      const page = await fetchPublicHtml(jobPage.toString(), false, true);
      pagesScanned += 1;
      const posting = readJobPosting(page.html);
      fromPosting = posting.website;
      // Only the posting's own text: the rest of a job board page is not about this employer.
      contacts.push(...extractContacts(posting.description, page.url.toString()));
    } catch {
      // Job boards often refuse automated requests; continue with the employer site.
    }
  }

  // 2. The employer's website. Saved and posted links are trusted; search results must name the company.
  let finalWebsite: string | undefined;
  const tried = new Set<string>();
  const visit = async (website: string, trust: "link" | "search" | "guess") => {
    const origin = safePublicUrl(website)?.origin;
    if (!origin || tried.has(origin)) return false;
    tried.add(origin);
    try {
      const homepage = await fetchPublicHtml(origin);
      const title = cheerio.load(homepage.html)("title, meta[property='og:site_name']").map((_, el) => `${cheerio.load(el).text()} ${el.attribs.content ?? ""}`).get().join(" ");
      if (trust === "search" && !looksLikeCompanySite(input.company, homepage.url.hostname, title)) return false;
      if (trust === "guess" && !titleNamesCompany(input.company, title)) return false;
      finalWebsite = homepage.url.origin;
      const scan = await scanSite(homepage);
      contacts.push(...scan.contacts);
      pagesScanned += scan.pagesScanned;
      return true;
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Could not read the company website";
      return false;
    }
  };

  for (const website of [provided?.origin, fromPosting]) {
    if (website && await visit(website, "link")) break;
  }
  // Search engines often refuse automated requests, so try the obvious domains first.
  if (!finalWebsite) {
    const previousError = lastError;
    for (const website of guessDomains(input.company)) {
      if (await visit(website, "guess")) break;
    }
    lastError = previousError; // A guessed domain that does not exist is not an error worth showing.
  }
  if (!finalWebsite) {
    const results = await searchCompanyWebsites(input.company, input.location).catch(() => [] as string[]);
    if (!results.length) lastError ??= "Search engines returned no results (they may be blocking automated requests)";
    for (const website of results.slice(0, 4)) {
      if (await visit(website, "search")) break;
    }
  }

  // 3. Search snippets, only when nothing hiring-related has turned up.
  if (!contacts.some((contact) => contact.type === "hiring")) {
    const indexed = await searchIndexedContacts(input.company, finalWebsite).catch(() => ({ contacts: [], pagesScanned: 0 }));
    contacts.push(...indexed.contacts);
    pagesScanned += indexed.pagesScanned;
  }

  const ranked = rankContacts(contacts);
  return {
    companyWebsite: finalWebsite ?? provided?.origin,
    contacts: ranked,
    // Kept for callers that email automatically: hiring addresses only.
    hrEmails: ranked.filter((contact) => contact.type === "hiring").map((contact) => contact.email),
    generalEmails: ranked.filter((contact) => contact.type === "general").map((contact) => contact.email),
    pagesScanned,
    error: ranked.length ? undefined : !finalWebsite ? lastError ?? "Could not locate the company website" : undefined,
  };
}
