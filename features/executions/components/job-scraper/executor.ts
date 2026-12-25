import { NonRetriableError } from "inngest";
import type { NodeExecutor } from "@/features/executions/types";
import { httpRequestChannel } from "@/inngest/channels/http-request";
import { inngest } from "@/inngest/client";
import { WAIT_HOURS, type Patience } from "@/features/computers/server/run";
import { normalizeJobSources, searchInApp, searchPlace } from "./scrape";
import { boardNames, needsBrowser, type InAppSource } from "./catalog";
import { mergeOutcomes } from "./merge";
import { readOnComputer, searchOnComputer } from "./own-computer";
import { alertComputerOff, smsAlertOf } from "./alerts";
import type { JobFreshness } from "./types";
import type { ReadOutput } from "./worker-contract";
import { getDescribedJobUrls, upsertMatchedJobs } from "./store";
import prisma from "@/lib/db";
import { addJobsToSheet, describedSheetUrls } from "./job-sheet";
import { getJobDedupeKey } from "./matching";
import { getJobSheetTarget } from "./sheet-target";
import { planDescriptions, type DescriptionPlan } from "./description";

type JobScraperData = {
  storage?: "mongodb" | "sheets";
  spreadsheet?: string;
  sheetName?: string;
  title?: string;
  location?: string;
  sources?: unknown;
  variableName?: string;
  freshness?: JobFreshness;
  /** Read each new listing's page for its full description. On unless turned off. */
  descriptions?: boolean;
  /** A run started by a trigger waits for the owner's computer when it is off. On unless turned off. */
  waitForComputer?: boolean;
  /** Also send a text when the computer is off, through the owner's Twilio account. */
  smsAlert?: boolean;
  smsCredentialId?: string;
  smsTo?: string;
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** What happened to descriptions on this run, in a sentence or two. */
function descriptionNote(read: number, plan: DescriptionPlan & { saved: number }, batch: ReadOutput | undefined) {
  const parts = [`Descriptions: ${read} read on this run${plan.saved ? `, ${plan.saved} saved earlier` : ""}.`];
  for (const { source, count } of plan.refused) {
    parts.push(`${boardNames[source]} does not allow automated visits to its job pages (robots.txt), so ${plural(count, "listing")} from it ${count === 1 ? "has" : "have"} none.`);
  }
  const waiting = plan.waiting + (batch?.left ?? 0);
  if (plan.queue.length && !batch) parts.push("Your computer did not answer, so the rest are tried on the next run.");
  else if (batch?.limited.length) parts.push(`${batch.limited.map((host) => host.replace(/^www\./, "")).join(" and ")} limited requests, so the rest are tried on the next run.`);
  else if (waiting) parts.push(`${plural(waiting, "more listing")} ${waiting === 1 ? "is" : "are"} left for the next run.`);
  return parts.join(" ");
}

export const jobScraperExecutor: NodeExecutor<JobScraperData> = async ({ data, nodeId, context, step, workflowId, runId, executionId = null, scope = "", unattended }) => {
  const channel = httpRequestChannel({ name: nodeId });
  const title = data.title?.trim();
  if (!title) {
    await inngest.realtime.publish(channel.status, { nodeId, status: "error", error: "Add a job title in the node settings" });
    throw new NonRetriableError("Job Scraper: Add a job title in the node settings");
  }
  const sources = normalizeJobSources(data.sources);
  const variableName = data.variableName?.trim() || "jobSearch";
  const freshness = data.freshness === "2days" || data.freshness === "all" ? data.freshness : "week";
  const sheets = data.storage === "sheets";

  await step.realtime.publish(`status-loading-${nodeId}`, channel.status, { nodeId, status: "loading" });
  try {
    const location = data.location?.trim() || "Anywhere";
    // Sources that need no browser are searched here, the rest on the workflow owner's own computer.
    const appSources = sources.filter((source): source is InAppSource => !needsBrowser(source));
    const browserSources = sources.filter(needsBrowser);
    const inApp = appSources.length
      ? await step.run(`job-scraper-search-${nodeId}`, () => searchInApp(title, location, appSources, freshness))
      : [];
    const onComputer = { step, runId, nodeId, scope, workflowId, executionId };
    // A run a trigger started waits for a computer that is off and says so; a run from the Run button just reports it.
    const patience: Patience | undefined = unattended && {
      until: data.waitForComputer === false ? 0 : unattended.since + WAIT_HOURS * 3_600_000,
      // At most one text a run (when it starts waiting, else when it goes on without), and one for a For each loop.
      alert: (stage, again) => alertComputerOff({
        workflowId, nodeId, executionId, stage, hours: WAIT_HOURS,
        sms: !again && (!scope || scope.endsWith(":1")) ? smsAlertOf(data) : undefined,
      }),
    };
    const fromComputer = browserSources.length
      ? await searchOnComputer(onComputer, { title, location: searchPlace(location), freshness, sources: browserSources }, patience)
      : undefined;
    const result = mergeOutcomes(sources, [...inApp, ...fromComputer?.outcomes ?? []]);
    const ownerId = sheets ? undefined : await step.run(`job-scraper-owner-${nodeId}`, async () => {
      const workflow = await prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true } });
      if (!workflow) throw new NonRetriableError("MongoDB save failed: The workflow owner could not be found");
      return workflow.userId;
    });

    // Full descriptions: read from each listing's page, unless it is saved with one already or its site does not allow it.
    let jobs = result.jobs;
    let descriptionsNote = "";
    if (data.descriptions !== false) {
      const plan = await step.run(`job-scraper-description-plan-${nodeId}`, async () => {
        const missing = result.jobs.filter((job) => !job.description);
        const urls = missing.map((job) => job.url);
        const described = new Set(ownerId
          ? await getDescribedJobUrls(ownerId, urls)
          : await describedSheetUrls(await getJobSheetTarget(workflowId, data.spreadsheet, data.sheetName), urls));
        return { ...await planDescriptions(missing.filter((job) => !described.has(job.url))), saved: described.size };
      });
      // A computer that didn't do the search isn't asked again.
      const batch = plan.queue.length && (!fromComputer || fromComputer.computer) ? await readOnComputer(onComputer, plan.queue) : undefined;
      jobs = result.jobs.map((job) => {
        const description = job.description ?? batch?.descriptions[job.url];
        return description ? { ...job, description } : job;
      });
      descriptionsNote = descriptionNote(jobs.filter((job) => job.description).length, plan, batch);
    }

    let persistence: { inserted: number; updated: number };
    if (sheets) {
      const saved = await step.run(`job-scraper-sheets-${nodeId}`, async () => addJobsToSheet(
        await getJobSheetTarget(workflowId, data.spreadsheet, data.sheetName),
        jobs.map((job) => ({
          job_id: getJobDedupeKey({ title: job.title, company: job.company, location: { displayName: job.location }, jobUrl: job.url }).slice(0, 16),
          company: job.company,
          title: job.title,
          location: job.location,
          source: job.source,
          job_url: job.url,
          apply_url: job.url,
          company_website: job.companyWebsite,
          posted_at: job.postedAt,
          found_at: `${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
          hr_email: job.hrEmails?.[0],
          email_type: job.hrEmails?.length ? "hiring" : "",
          email_source: job.hrEmails?.length ? job.url : "",
          status: job.hrEmails?.length ? "ready" : "new",
          description: job.description,
        })),
      ));
      persistence = { inserted: saved.added, updated: saved.described };
    } else try {
      persistence = await step.run(`job-scraper-mongodb-${nodeId}`, async () => upsertMatchedJobs({
        userId: ownerId ?? "",
        workflowId,
        searchTitle: title,
        searchLocation: location,
        freshness,
        jobs,
      }));
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Unknown database error";
      throw new Error(`MongoDB save failed: ${detail}`);
    }

    await step.realtime.publish(`status-success-${nodeId}`, channel.status, { nodeId, status: "success" });
    return {
      ...context,
      [variableName]: {
        title,
        location,
        freshness,
        total: jobs.length,
        saved: persistence.inserted + persistence.updated,
        inserted: persistence.inserted,
        updated: persistence.updated,
        jobs,
        // Per board: how many listings it gave, or why none, e.g. "Shine 0 (57 listings, none from the past 2 days)".
        summary: result.sources.map((report) => `${boardNames[report.source]} ${report.found}${report.note ? ` (${report.note})` : ""}`).join(" · "),
        descriptions: jobs.filter((job) => job.description).length,
        descriptionsNote,
        // The owner's computer that searched the boards that need a browser, by name.
        computer: fromComputer?.computer ?? "",
        alertNote: fromComputer?.note ?? "",
        sources: result.sources,
        sourceErrors: result.errors,
      },
    };
  } catch (error) {
    await inngest.realtime.publish(channel.status, {
      nodeId,
      status: "error",
      error: error instanceof Error ? error.message : "Unable to scrape and save job listings",
    });
    throw error;
  }
};
