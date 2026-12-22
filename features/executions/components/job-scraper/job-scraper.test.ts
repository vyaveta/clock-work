/** The app's side of the job search: no browser and no network (fetch is replaced where it is used). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { linkedinBoard } from "./boards/linkedin";
import { remoteApis, remoteBoard } from "./boards/remote";
import { runBoard } from "./boards/run";
import { descriptionFromPage, htmlToText, planDescriptions, robotsAllow, robotsRules } from "./description";
import { matchesTitle, toPostedDate } from "./filters";
import { canonicalJobUrl, extractHrEmails, type JobListing } from "./listing";
import { describeFailure, mergeOutcomes } from "./merge";
import { normalizeJobSources, searchInApp } from "./scrape";
import { readOnWorker, searchOnWorker } from "./worker-client";
import type { StepTools } from "@/features/executions/types";

const today = new Date().toISOString().slice(0, 10);
const query = { title: "Software Developer", location: "Bangalore", freshness: "week" as const };

const linkedinPage = `<ul class="jobs-search__results-list"><li><div class="base-card">
  <a class="base-card__full-link" href="https://in.linkedin.com/jobs/view/software-developer-at-acme-123?refId=abc&trackingId=xyz">Software Developer</a>
  <h4 class="base-search-card__subtitle"><a href="https://in.linkedin.com/company/acme">Acme</a></h4>
  <span class="job-search-card__location">Bengaluru, Karnataka, India</span>
  <time datetime="${today}">Today</time>
</div></li></ul>`;

/** A fetch that answers in turn from a list, repeating its last answer, and notes what was asked. */
function answers(...list: Array<{ status?: number; body?: string }>) {
  const asked: string[] = [];
  const fetcher = (async (input: string | URL) => {
    asked.push(String(input));
    const { status = 200, body = "" } = list[Math.min(asked.length, list.length) - 1];
    return new Response(body, { status });
  }) as typeof fetch;
  return { fetcher, asked };
}

test("LinkedIn: one address per job, and one patient retry when it limits requests", async () => {
  const { fetcher, asked } = answers({ status: 429 }, { body: linkedinPage });
  const waits: number[] = [];
  const result = await runBoard(linkedinBoard({ fetcher, pause: async (ms) => waits.push(ms) }), query);

  assert.deepEqual(result.jobs, [{
    title: "Software Developer", company: "Acme", location: "Bengaluru, Karnataka, India", source: "linkedin",
    url: "https://in.linkedin.com/jobs/view/software-developer-at-acme-123", postedAt: today, description: undefined,
  }]);
  assert.deepEqual(waits, [6_000]);
  assert.equal(asked[0], "https://www.linkedin.com/jobs/search?keywords=Software+Developer&location=Bangalore&f_TPR=r604800");

  // LinkedIn's own status, which a real Response cannot be built with.
  const refusing = (async () => ({ ok: false, status: 999 })) as unknown as typeof fetch;
  await assert.rejects(runBoard(linkedinBoard({ fetcher: refusing }), query), /HTTP 999/);
});

test("remote boards: matching titles open to the place, and only server failures tried again", async () => {
  const jobs = JSON.stringify({ jobs: [
    { title: "Senior Software Developer", company_name: "Acme", candidate_required_location: "Worldwide", url: "https://remotive.com/job/1", publication_date: `${today}T08:00:00`, description: "<p>Ship it</p>" },
    { title: "Software Developer", company_name: "Initech", candidate_required_location: "USA only", url: "https://remotive.com/job/2", publication_date: today },
    { title: "Designer", company_name: "Acme", candidate_required_location: "Worldwide", url: "https://remotive.com/job/3", publication_date: today },
  ] });
  const flaky = answers({ status: 503 }, { status: 502 }, { body: jobs });
  const waits: number[] = [];
  const result = await runBoard(remoteBoard(remoteApis.remotive, { fetcher: flaky.fetcher, pause: async (ms) => waits.push(ms) }), { ...query, location: "India" });
  assert.deepEqual(result.jobs, [{
    title: "Senior Software Developer", company: "Acme", location: "Remote (Worldwide)", source: "remotive",
    url: "https://remotive.com/job/1", postedAt: today, description: "Ship it",
  }]);
  assert.deepEqual(waits, [1_000, 2_000]);

  const elsewhere = answers({ body: JSON.stringify({ jobs: [{ title: "Software Developer", candidate_required_location: "USA only", url: "https://remotive.com/job/2" }] }) });
  const none = await runBoard(remoteBoard(remoteApis.remotive, { fetcher: elsewhere.fetcher }), { ...query, location: "India" });
  assert.equal(none.note, "1 matching remote job, none open to applicants in India");

  const missing = answers({ status: 404 });
  await assert.rejects(runBoard(remoteBoard(remoteApis.jobicy, { fetcher: missing.fetcher }), query), /HTTP 404/);
  assert.equal(missing.asked.length, 1);
});

test("the in-app search reports each source's failure without losing the others", async (context) => {
  context.mock.method(globalThis, "fetch", async (input: string | URL) => String(input).includes("linkedin")
    ? new Response(linkedinPage)
    : new Response("", { status: 403 }));
  const outcomes = await searchInApp("Software Developer", "Anywhere", ["linkedin", "remoteok"], "week");
  assert.deepEqual(outcomes.map((outcome) => [outcome.source, outcome.jobs.length, outcome.error]), [
    ["linkedin", 1, undefined],
    ["remoteok", 0, "Remote OK blocks automated requests (HTTP 403)"],
  ]);
});

test("results are merged in the chosen order, with each opening once", () => {
  const job = (source: JobListing["source"], url: string, company = "Acme"): JobListing => ({ source, url, company, title: "Developer", location: "Pune, India" });
  const merged = mergeOutcomes(["shine", "linkedin", "naukri"], [
    { source: "linkedin", jobs: [job("linkedin", "https://linkedin.com/1"), job("linkedin", "https://linkedin.com/2", "Company not listed")] },
    { source: "shine", jobs: [job("shine", "https://shine.com/1")] },
  ]);
  assert.deepEqual(merged.jobs.map((item) => item.url), ["https://shine.com/1", "https://linkedin.com/2"]);
  assert.deepEqual(merged.sources, [{ source: "shine", found: 1 }, { source: "linkedin", found: 2 }, { source: "naukri", found: 0, note: "Naukri was not searched" }]);
  assert.deepEqual(merged.errors, [{ source: "naukri", message: "Naukri was not searched" }]);
});

test("failures are said in plain words", () => {
  const said = (message: string) => describeFailure("indeed", new Error(message));
  assert.equal(said("HTTP 403"), "Indeed blocks automated requests (HTTP 403)");
  assert.equal(said("HTTP 429"), "Indeed is limiting requests right now. Try again in a few minutes");
  assert.equal(said("HTTP 500"), "Indeed returned HTTP 500");
  assert.equal(said("page.goto: Timeout 30000ms exceeded.\nCall log:\n  - navigating"), "Indeed did not answer in time");
  assert.equal(said("page.goto: net::ERR_NAME_NOT_RESOLVED at https://www.indeed.com/jobs"), "Could not reach Indeed");
  assert.equal(said("Indeed requires signing in"), "Indeed requires signing in");
});

test("listing details: one address per job, hiring mailboxes, dates, titles and saved source choices", () => {
  assert.equal(canonicalJobUrl("https://www.linkedin.com/jobs/view/42?trk=x#top"), "https://www.linkedin.com/jobs/view/42");
  assert.equal(canonicalJobUrl("https://www.indeed.com/rc/clk?jk=1"), "https://www.indeed.com/rc/clk?jk=1");
  assert.deepEqual(extractHrEmails("Mail careers [at] acme.example or john@acme.example"), ["careers@acme.example"]);
  assert.equal(toPostedDate("3 weeks ago", Date.parse("2026-12-22T12:00:00Z")), "2026-12-01");
  assert.equal(toPostedDate("Few hours ago", Date.parse("2026-12-22T12:00:00Z")), "2026-12-22");
  assert.ok(matchesTitle("MERN Stack Intern", "MERN Stack Developer"));
  assert.ok(!matchesTitle("Sales Executive", "Software Developer"));
  assert.deepEqual(normalizeJobSources(["shine", "shine", "apify"]), ["shine"]);
  assert.equal(normalizeJobSources(undefined).length, 8);
});

test("descriptions come from the structured data, else the page's own markup", () => {
  const posting = JSON.stringify({ "@graph": [{ "@type": "JobPosting", description: "&lt;p&gt;Design, build and run our customer-facing services.&lt;/p&gt;" }] });
  assert.equal(descriptionFromPage({ scripts: ["{broken", posting], markup: "<p>Other</p>" }), "Design, build and run our customer-facing services.");
  assert.equal(descriptionFromPage({ scripts: [], markup: "<ul><li>Write code</li><li>Review code from the team</li></ul>" }), "• Write code\n• Review code from the team");
  assert.equal(descriptionFromPage({ scripts: [], markup: "<p>Too short</p>" }), undefined);
  assert.equal(htmlToText("<p>One</p><p>Two</p>"), "One\n\nTwo");
});

test("listing pages are planned only where robots.txt allows, taking boards in turn", async () => {
  const rules = robotsRules("User-agent: *\nDisallow: /viewjob\nAllow: /jobs\n");
  assert.equal(robotsAllow(rules, "/viewjob?jk=1"), false);
  assert.equal(robotsAllow(rules, "/jobs/1"), true);

  const robots = (async (input: string | URL) => new Response(String(input).includes("indeed") ? "User-agent: *\nDisallow: /" : "")) as typeof fetch;
  const plan = await planDescriptions([
    { source: "shine", url: "https://www.shine.com/jobs/1" },
    { source: "shine", url: "https://www.shine.com/jobs/2" },
    { source: "internshala", url: "https://internshala.com/job/detail/1" },
    { source: "indeed", url: "https://www.indeed.com/viewjob?jk=1" },
    { source: "remotive", url: "https://remotive.com/job/1" },
  ], 2, robots);
  assert.deepEqual(plan, {
    queue: ["https://www.shine.com/jobs/1", "https://internshala.com/job/detail/1"],
    refused: [{ source: "indeed", count: 1 }],
    waiting: 1,
  });
});

/** A step whose invoke answers from `reply`, by step id; `undefined` stands for a failed invocation. */
function fakeStep(reply: Record<string, unknown>) {
  const calls: Array<{ id: string; data: unknown; to: string }> = [];
  const step = {
    async invoke(id: string, options: { function: { opts: { appId: string; functionId: string } }; data: unknown }) {
      calls.push({ id, data: options.data, to: `${options.function.opts.appId}-${options.function.opts.functionId}` });
      if (reply[id] === undefined) throw new Error("invocation failed");
      return reply[id];
    },
  } as unknown as StepTools;
  return { step, calls };
}

const input = { ...query, sources: ["shine", "indeed"] as Array<"shine" | "indeed"> };

test("without the worker, its sources say so and no search is asked of it", async () => {
  const { step, calls } = fakeStep({});
  const outcomes = await searchOnWorker(step, "n1", input);
  assert.deepEqual(outcomes.map((outcome) => outcome.error), [
    "Shine needs the job search worker, which is not running",
    "Indeed needs the job search worker, which is not running",
  ]);
  assert.deepEqual(calls.map((call) => call.to), ["clockwork-scraper-ping"]);
});

test("with the worker, its results come back; a search or a page batch that fails is reported", async () => {
  const found = [{ source: "shine", jobs: [], note: "No listings for this title" }];
  const { step, calls } = fakeStep({
    "job-scraper-worker-ping-n1": { ok: true },
    "job-scraper-worker-search-n1": { outcomes: found },
    "job-scraper-worker-read-n1-0": { descriptions: {}, limited: [] },
  });
  assert.deepEqual(await searchOnWorker(step, "n1", input), found);
  assert.deepEqual(calls[1], { id: "job-scraper-worker-search-n1", data: input, to: "clockwork-scraper-search-boards" });
  assert.deepEqual(await readOnWorker(step, "n1", 0, { urls: ["https://www.shine.com/jobs/1"], skipHosts: [] }), { descriptions: {}, limited: [] });
  assert.equal(await readOnWorker(step, "n1", 1, { urls: ["https://www.shine.com/jobs/2"], skipHosts: [] }), undefined);

  const failing = fakeStep({ "job-scraper-worker-ping-n1": { ok: true } });
  assert.deepEqual((await searchOnWorker(failing.step, "n1", input)).map((outcome) => outcome.error), [
    "Shine was not searched: the job search worker did not finish",
    "Indeed was not searched: the job search worker did not finish",
  ]);
});
