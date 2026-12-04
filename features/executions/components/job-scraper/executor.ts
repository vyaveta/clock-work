import { NonRetriableError } from "inngest";
import type { NodeExecutor } from "@/features/executions/types";
import { httpRequestChannel } from "@/inngest/channels/http-request";
import { inngest } from "@/inngest/client";
import { normalizeJobSources, scrapeJobs } from "./scrape";
import type { JobFreshness } from "./types";
import { upsertMatchedJobs } from "./store";
import prisma from "@/lib/db";
import { addJobsToSheet } from "./job-sheet";
import { getJobDedupeKey } from "./matching";
import { getJobSheetTarget } from "./sheet-target";

type JobScraperData = {
  storage?: "mongodb" | "sheets";
  spreadsheet?: string;
  sheetName?: string;
  title?: string;
  location?: string;
  sources?: unknown;
  variableName?: string;
  freshness?: JobFreshness;
};

export const jobScraperExecutor: NodeExecutor<JobScraperData> = async ({ data, nodeId, context, step, workflowId }) => {
  const channel = httpRequestChannel({ name: nodeId });
  const title = data.title?.trim();
  if (!title) {
    await inngest.realtime.publish(channel.status, { nodeId, status: "error", error: "Add a job title in the node settings" });
    throw new NonRetriableError("Job Scraper: Add a job title in the node settings");
  }
  const sources = normalizeJobSources(data.sources);
  const variableName = data.variableName?.trim() || "jobSearch";
  const freshness = data.freshness === "2days" || data.freshness === "all" ? data.freshness : "week";

  await step.realtime.publish(`status-loading-${nodeId}`, channel.status, { nodeId, status: "loading" });
  try {
    const location = data.location?.trim() || "Anywhere";
    const result = await step.run(`job-scraper-${nodeId}`, () => scrapeJobs(title, location, sources, freshness));
    let persistence: { inserted: number; updated: number };
    if (data.storage === "sheets") {
      const saved = await step.run(`job-scraper-sheets-${nodeId}`, async () => addJobsToSheet(
        await getJobSheetTarget(workflowId, data.spreadsheet, data.sheetName),
        result.jobs.map((job) => ({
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
        })),
      ));
      persistence = { inserted: saved.added, updated: 0 };
    } else try {
      persistence = await step.run(`job-scraper-mongodb-${nodeId}`, async () => {
        const workflow = await prisma.workFlow.findUnique({
          where: { id: workflowId },
          select: { userId: true },
        });
        if (!workflow) throw new Error("The workflow owner could not be found");

        return upsertMatchedJobs({
          userId: workflow.userId,
          workflowId,
          searchTitle: title,
          searchLocation: location,
          freshness,
          jobs: result.jobs,
        });
      });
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
        total: result.jobs.length,
        saved: persistence.inserted + persistence.updated,
        inserted: persistence.inserted,
        updated: persistence.updated,
        jobs: result.jobs,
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
