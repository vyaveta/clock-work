/** The sources read with the browser, against pages served from memory in each site's markup. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { browserBoards } from "@/features/executions/components/job-scraper/boards/browser";
import { readListingPages } from "@/features/executions/components/job-scraper/boards/listing-page";
import { runBoard } from "@/features/executions/components/job-scraper/boards/run";
import { fixtureSite, testPool, type Fixture } from "./fixtures";
import { searchBoards } from "./tasks";

const today = new Date().toISOString().slice(0, 10);
const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60_000).toISOString().slice(0, 10);

type Cards = { id: string; title: string; company?: string; location?: string; posted?: string; internship?: boolean };

const internshalaPage = (cards: Cards[]) => cards.map(({ id, title, company = "Acme", location = "Bangalore", posted = "Today", internship }) => `
  <div class="individual_internship" id="individual_internship_${id}" employment_type="${internship ? "internship" : "job"}">
    <h3><a class="job-title-href" href="/job/detail/${id}">  ${title}
    </a></h3>
    <p class="company-name">${company}</p>
    <div class="locations"><span>${location}</span></div>
    <div class="status-success">${posted}</div>
  </div>`).join("");

const shinePage = (cards: Cards[]) => cards.map(({ id, title, company = "Acme", location = "Bangalore", posted = "Today" }) => `
  <article class="result-card_card__a1">
    <a class="result-card_hit__b2" href="/jobs/${id}?from=search">${title}</a>
    <div class="result-card_company__c3">${company}</div>
    <span class="result-card_meta-text__d4">2 to 5 Yrs</span>
    <span class="result-card_meta-text__d4">${location}</span>
    <span class="result-card_posted__e5">${posted}</span>
  </article>`).join("");

const internshala = "https://internshala.com/jobs/keywords-software-developer/in-bangalore/";
const internships = "https://internshala.com/internships/keywords-software-developer/in-bangalore/";
const shine = "https://www.shine.com/job-search/software-developer-jobs-in-bangalore";
const query = { title: "Software Developer", location: "Bangalore", freshness: "week" as const };

async function search(source: keyof typeof browserBoards, pages: Record<string, Fixture | Fixture[]>, asked = query) {
  const site = fixtureSite(pages);
  const pool = testPool(site);
  try {
    return { result: await runBoard(browserBoards[source](() => pool.open(source)), asked), requests: site.requests };
  } finally {
    await pool.close();
  }
}

test("Internshala reads both lists, page by page, and keeps what fits the place and the date", async () => {
  const { result, requests } = await search("internshala", {
    [internshala]: internshalaPage([
      { id: "1", title: "Software Developer" },
      { id: "2", title: "Backend Developer", location: "Delhi" },
      { id: "3", title: "Old Developer", posted: "3 weeks ago" },
    ]),
    [`${internshala}page-2/`]: internshalaPage([{ id: "4", title: "Java Developer", location: "Work from home", posted: "2 days ago" }]),
    // Past the last page the site sends the visitor back.
    [`${internshala}page-3/`]: `<script>history.replaceState(null, "", "/jobs/keywords-software-developer/in-bangalore/page-2/")</script>${internshalaPage([{ id: "9", title: "Repeat Developer" }])}`,
    [internships]: internshalaPage([{ id: "5", title: "Web Developer", internship: true, location: "Bengaluru" }]),
  });

  assert.deepEqual(result.jobs.map((job) => [job.url, job.title, job.location, job.postedAt]), [
    ["https://internshala.com/job/detail/1", "Software Developer", "Bangalore", today],
    ["https://internshala.com/job/detail/5", "Web Developer (Internship)", "Bengaluru", today],
    ["https://internshala.com/job/detail/4", "Java Developer", "Work from home", daysAgo(2)],
  ]);
  assert.equal(result.jobs[0].company, "Acme");
  assert.equal(result.jobs[0].source, "internshala");
  // Internships had no second page, so no third was asked for.
  assert.ok(!requests.includes(`${internships}page-3/`), requests.join("\n"));
});

test("Internshala numbers its pages under the address it redirected to", async () => {
  const landed = "https://internshala.com/jobs/keywords-software-developer/";
  const { result } = await search("internshala", {
    [internshala]: `<script>history.replaceState(null, "", "/jobs/keywords-software-developer/")</script>${internshalaPage([{ id: "1", title: "Software Developer" }])}`,
    [`${landed}page-2/`]: internshalaPage([{ id: "2", title: "Software Developer II" }]),
  });
  assert.deepEqual(result.jobs.map((job) => job.url), ["https://internshala.com/job/detail/1", "https://internshala.com/job/detail/2"]);
});

test("Shine reads three pages, sorted by date when there is a date limit, and keeps matching titles", async () => {
  const { result, requests } = await search("shine", {
    [`${shine}?sort=1`]: shinePage([{ id: "1", title: "Software Developer" }, { id: "2", title: "Sales Executive" }]),
    [`${shine}-2?sort=1`]: shinePage([{ id: "3", title: "Senior Software Development Engineer" }]),
    [`${shine}-3?sort=1`]: { status: 500, body: "<title>Error</title>" },
  });
  // A later page failing keeps the earlier ones. The tracking query is dropped from links.
  assert.deepEqual(result.jobs.map((job) => job.url), ["https://www.shine.com/jobs/1", "https://www.shine.com/jobs/3"]);
  assert.equal(result.jobs[0].location, "Bangalore");
  assert.equal(requests.filter((url) => url === `${shine}-3?sort=1`).length, 3);
});

test("Shine says why nothing is left", async () => {
  const { result } = await search("shine", { [`${shine}?sort=1`]: shinePage([{ id: "2", title: "Sales Executive" }]) });
  assert.deepEqual(result, { jobs: [], note: "1 listing, none with a matching title" });
});

test("Indeed reads listing cards, and Naukri the structured data when a page has it", async () => {
  const indeed = await search("indeed", {
    "https://www.indeed.com/jobs?q=Software+Developer&l=Bangalore&fromage=7": `
      <div class="job_seen_beacon">
        <h2><a href="/rc/clk?jk=abc">Software Developer</a></h2>
        <span class="companyName"><a href="/cmp/acme">Acme</a></span><div class="companyLocation">Bengaluru</div>
        <span class="date">Posted 2 days ago</span><p>Write to careers@acme.example</p>
      </div>`,
  });
  assert.deepEqual(indeed.result.jobs, [{
    title: "Software Developer", company: "Acme", location: "Bengaluru", source: "indeed",
    url: "https://www.indeed.com/rc/clk?jk=abc", postedAt: daysAgo(2), hrEmails: ["careers@acme.example"],
  }]);

  const listing = { "@type": "ItemList", itemListElement: [{ item: {
    title: "Java Developer", url: "/job-listings-java-developer-1", datePosted: today,
    hiringOrganization: { name: "Initech", sameAs: ["https://initech.example"] },
    jobLocation: { address: { addressLocality: "Pune" } }, description: "<p>Build services</p>",
  } }] };
  const naukri = await search("naukri", {
    "https://www.naukri.com/jobs?k=Software+Developer&l=Bangalore&jobAge=7": `<script type="application/ld+json">${JSON.stringify(listing)}</script>`,
  });
  assert.deepEqual(naukri.result.jobs, [{
    title: "Java Developer", company: "Initech", location: "Pune", source: "naukri", postedAt: today,
    url: "https://www.naukri.com/job-listings-java-developer-1", description: "Build services", companyWebsite: "https://initech.example/",
  }]);
});

test("boards are searched side by side: a blocked or silent one says why and the others still count", async () => {
  const site = fixtureSite({
    "https://www.indeed.com/jobs?q=Software+Developer&l=Bangalore&fromage=7": { status: 403, body: "<title>Request Blocked</title>" },
    "https://www.naukri.com/jobs?k=Software+Developer&l=Bangalore&jobAge=7": "<title>No results markup</title>",
    [`${shine}?sort=1`]: shinePage([{ id: "1", title: "Software Developer" }]),
    [internshala]: { hang: true },
  });
  const pool = testPool(site, { maxSessions: 4 });
  try {
    const events: string[] = [];
    const { outcomes } = await searchBoards(pool, { ...query, sources: ["indeed", "naukri", "shine", "internshala"] }, (event) => events.push(event), 3_000);
    assert.deepEqual(outcomes.map((outcome) => [outcome.source, outcome.jobs.length, outcome.error]), [
      ["indeed", 0, "Indeed blocks automated requests (HTTP 403)"],
      ["naukri", 0, "Naukri did not return readable listings"],
      ["shine", 1, undefined],
      ["internshala", 0, "Internshala did not answer in time"],
    ]);
    assert.equal(site.requests.filter((url) => url.includes("indeed.com")).length, 1);
    assert.equal(events.filter((event) => event === "search.failed").length, 3);
  } finally {
    await pool.close();
  }
});

test("listing pages give full descriptions, and a site that refuses is left alone", async () => {
  const posting = { "@type": "JobPosting", description: "<p>About the role</p><ul><li>Write TypeScript every day, with care</li></ul>" };
  const site = fixtureSite({
    "https://www.shine.com/jobs/1": `<script type="application/ld+json">${JSON.stringify(posting)}</script>`,
    "https://www.shine.com/jobs/2": "<p>Nothing to see</p>",
    "https://internshala.com/job/detail/1": "<div class='internship_details'><p>Selected intern's day-to-day responsibilities include testing.</p></div>",
    "https://www.naukri.com/job-listings-1": { status: 403, body: "<title>Access Denied</title>" },
  });
  const pool = testPool(site);
  try {
    const batch = await readListingPages(
      ["https://www.shine.com/jobs/1", "https://www.shine.com/jobs/2", "https://internshala.com/job/detail/1", "https://www.naukri.com/job-listings-1", "https://www.naukri.com/job-listings-2", "https://www.example.com/jobs/1"],
      (source) => pool.open(source),
      { deadline: Date.now() + 60_000 },
    );
    assert.deepEqual(batch, {
      descriptions: {
        "https://www.shine.com/jobs/1": "About the role\n\n• Write TypeScript every day, with care",
        "https://internshala.com/job/detail/1": "Selected intern's day-to-day responsibilities include testing.",
      },
      limited: ["www.naukri.com"],
      left: 0,
    });
    assert.ok(!site.requests.includes("https://www.naukri.com/job-listings-2"));
    // Only the job boards are opened, whatever is asked for.
    assert.ok(!site.requests.some((url) => url.includes("example.com")));
  } finally {
    await pool.close();
  }
});

test("pages there is no time for are counted, so the run can say that they are left", async () => {
  const site = fixtureSite({});
  const pool = testPool(site);
  try {
    const urls = ["https://www.shine.com/jobs/1", "https://www.shine.com/jobs/2", "https://internshala.com/job/detail/1"];
    assert.deepEqual(await readListingPages(urls, (source) => pool.open(source), { deadline: Date.now() - 1 }), { descriptions: {}, limited: [], left: 3 });
    assert.deepEqual(site.requests, []);
  } finally {
    await pool.close();
  }
});
