import { NonRetriableError } from "inngest";
import type { NodeExecutor } from "@/features/executions/types";
import { httpRequestChannel } from "@/inngest/channels/http-request";
import { inngest } from "@/inngest/client";
import prisma from "@/lib/db";
import { getMatchedJobsNeedingHrEmails, getMatchedJobsWithHrEmails, updateMatchedJobHrEmails } from "../job-scraper/store";
import { findCompanyHrEmails, type HrEmailSearch } from "./scrape";
import { getRowsNeedingEmail, updateJobRow } from "../job-scraper/job-sheet";
import { getJobSheetTarget } from "../job-scraper/sheet-target";

// Notes this step writes, which it may replace on a later run; anything else in notes is the user's.
const ownNote = /^(?:No email published on|Company website not found|Could not read|The listing does not name|Search engines gave no results|Only a general inbox)/;

type HrEmailFinderData = {
  storage?: "mongodb" | "sheets";
  spreadsheet?: string;
  sheetName?: string;
  maxJobs?: number;
  variableName?: string;
};

export const hrEmailFinderExecutor: NodeExecutor<HrEmailFinderData> = async ({ data, nodeId, context, step, workflowId }) => {
  const channel = httpRequestChannel({ name: nodeId });
  const variableName = data.variableName?.trim() || "hrContacts";
  const maxJobs = Math.min(50, Math.max(1, Math.floor(data.maxJobs ?? 25)));

  await step.realtime.publish(`status-loading-${nodeId}`, channel.status, { nodeId, status: "loading" });
  try {
    if (data.storage === "sheets") {
      const target = () => getJobSheetTarget(workflowId, data.spreadsheet, data.sheetName);
      const rows = await step.run(`hr-email-sheet-rows-${nodeId}`, async () => getRowsNeedingEmail(await target(), maxJobs));
      const cache = new Map<string, HrEmailSearch>();
      const jobs = [];

      for (const row of rows) {
        const key = `${row.company}|${row.company_website ?? ""}`.toLowerCase();
        const found = await step.run(`hr-email-sheet-scan-${nodeId}-${row.row_number}`, async () => cache.get(key) ?? findCompanyHrEmails({
          company: row.company,
          location: row.location ?? "",
          companyWebsite: row.company_website || undefined,
          jobUrl: row.job_url || undefined,
          // Saved by Job search; its addresses count even when the job page cannot be read again.
          description: row.description || undefined,
        })) as HrEmailSearch;
        cache.set(key, found);

        const best = found.contacts[0];
        // General inboxes are marked for the user to approve rather than treated as ready.
        const status = !best ? "needs_email" : best.type === "hiring" ? "ready" : "needs_review";
        // Say why nothing was found, without touching notes the user wrote.
        const currentNote = row.notes?.trim() ?? "";
        const note = !currentNote || ownNote.test(currentNote) ? (best ? "" : found.note) : currentNote;
        const saved = await step.run(`hr-email-sheet-save-${nodeId}-${row.row_number}`, async () => updateJobRow(await target(), row, {
          status,
          ...(best ? { hr_email: best.email, email_type: best.type, email_source: best.source } : {}),
          ...(!row.company_website && found.companyWebsite ? { company_website: found.companyWebsite } : {}),
          ...(note !== currentNote ? { notes: note } : {}),
        }));
        jobs.push({
          company: row.company,
          title: row.title,
          website: found.companyWebsite ?? row.company_website ?? "",
          hrEmails: found.hrEmails,
          email: best?.email ?? "",
          emailType: best?.type ?? "",
          status: saved === "same_contact" ? saved : status,
          note: found.note,
          pagesScanned: found.pagesScanned,
        });
      }

      await step.realtime.publish(`status-success-${nodeId}`, channel.status, { nodeId, status: "success" });
      return {
        ...context,
        [variableName]: {
          scanned: jobs.length,
          found: jobs.filter((job) => job.emailType === "hiring").length,
          general: jobs.filter((job) => job.emailType === "general").length,
          emailsFound: jobs.reduce((count, job) => count + job.hrEmails.length, 0),
          websitesFound: jobs.filter((job) => job.website).length,
          pagesScanned: jobs.reduce((count, job) => count + job.pagesScanned, 0),
          jobs,
        },
      };
    }

    const workflow = await step.run(`hr-email-owner-${nodeId}`, () => prisma.workFlow.findUnique({
      where: { id: workflowId },
      select: { userId: true },
    }));
    if (!workflow) throw new NonRetriableError("HR Email Finder: Workflow owner could not be found");

    const jobs = await step.run(`hr-email-load-matched-jobs-${nodeId}`, async () => {
      const matchedJobs = await getMatchedJobsNeedingHrEmails(workflow.userId, workflowId, maxJobs);
      return matchedJobs.map((job) => ({ ...job, _id: String(job._id) }));
    });
    const results: Array<{
      jobId: string;
      title: string;
      company: string;
      jobUrl: string;
      companyWebsite?: string;
      hrEmails: string[];
      status: "found" | "not_found" | "website_not_found" | "error";
      pagesScanned: number;
      note: string;
    }> = [];
    const errors: Array<{ company: string; message: string }> = [];

    for (const job of jobs) {
      const jobId = job._id;
      let discovery: HrEmailSearch;
      try {
        discovery = await step.run(`hr-email-scan-${nodeId}-${jobId}`, () => findCompanyHrEmails({
          company: job.company,
          location: job.location,
          companyWebsite: job.companyWebsite,
          jobUrl: job.url,
          description: job.description,
        })) as HrEmailSearch;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Could not scan the company website";
        discovery = { companyWebsite: job.companyWebsite, hrEmails: [], generalEmails: [], contacts: [], pagesScanned: 0, note: message, error: message };
      }

      const status = discovery.hrEmails.length
        ? "found"
        : !discovery.companyWebsite
          ? "website_not_found"
          : discovery.error ? "error" : "not_found";

      try {
        await step.run(`hr-email-save-${nodeId}-${jobId}`, () => updateMatchedJobHrEmails({
          id: jobId,
          companyWebsite: discovery.companyWebsite,
          hrEmails: discovery.hrEmails,
          generalEmails: discovery.generalEmails,
          status,
          // Why no hiring address was found, in a sentence.
          error: discovery.hrEmails.length ? undefined : discovery.note,
        }));
      } catch (error) {
        throw new Error(`MongoDB HR contact update failed: ${error instanceof Error ? error.message : "Unknown database error"}`);
      }

      if (status === "error" || status === "website_not_found") errors.push({ company: job.company, message: discovery.note });
      results.push({
        jobId,
        title: job.title,
        company: job.company,
        jobUrl: job.url,
        companyWebsite: discovery.companyWebsite,
        hrEmails: discovery.hrEmails,
        status,
        pagesScanned: discovery.pagesScanned,
        note: discovery.note,
      });
    }

    const found = results.filter((result) => result.hrEmails.length > 0).length;
    await step.run("hr-email-outreach-tasks-" + nodeId, async () => {
      const jobsWithEmails = await getMatchedJobsWithHrEmails(workflow.userId, workflowId);
      const tasks = jobsWithEmails.flatMap((job) => job.hrEmails.map((contactEmail) => ({
        userId: workflow.userId,
        workflowId,
        jobId: String(job._id),
        contactEmail: contactEmail.toLowerCase(),
        jobTitle: job.title,
        company: job.company,
        jobUrl: job.url,
      })));
      if (tasks.length) await prisma.outreachTask.createMany({ data: tasks, skipDuplicates: true });
      return { createdCandidates: tasks.length };
    });
    await step.realtime.publish(`status-success-${nodeId}`, channel.status, { nodeId, status: "success" });
    return {
      ...context,
      [variableName]: {
        scanned: results.length,
        found,
        emailsFound: results.reduce((count, result) => count + result.hrEmails.length, 0),
        websitesFound: results.filter((result) => result.companyWebsite).length,
        pagesScanned: results.reduce((count, result) => count + result.pagesScanned, 0),
        jobs: results,
        errors,
      },
    };
  } catch (error) {
    await inngest.realtime.publish(channel.status, {
      nodeId,
      status: "error",
      error: error instanceof Error ? error.message : "HR email search failed",
    });
    throw error;
  }
};
