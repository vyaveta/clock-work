import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { campaignWorkflows } from "@/features/campaigns/server/overview";
import { deleteJobs, pickJobs, type JobSelection } from "@/features/campaigns/server/delete-jobs";
import { CLEANUP, parseCleanupDays, parseJobIds } from "@/features/campaigns/job-cleanup";
import { MANUAL_WORKFLOW_ID } from "@/features/campaigns/manual-job";

/**
 * Deletes jobs from the campaign list: the ones named in `ids`, or those last found more than `olderThanDays` days
 * ago. Nothing is erased (see server/delete-jobs.ts). `dryRun` only says how many it would delete.
 */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs");
  if (refused) return refused;
  const userId = session.user.id;

  const input = await request.json().catch(() => null) as { ids?: unknown; olderThanDays?: unknown; keepEmailed?: unknown; dryRun?: unknown } | null;
  if (!input || typeof input !== "object") return Response.json({ error: "Choose the jobs to delete." }, { status: 400 });

  let selection: JobSelection;
  if (input.ids !== undefined) {
    const ids = parseJobIds(input.ids);
    if (!ids) return Response.json({ error: "Choose the jobs to delete." }, { status: 400 });
    selection = { by: "ids", ids };
  } else {
    const days = parseCleanupDays(input.olderThanDays);
    if (days === null) return Response.json({ error: `Enter a whole number of days, from ${CLEANUP.minDays} to ${CLEANUP.maxDays}.` }, { status: 400 });
    const workflows = await campaignWorkflows(userId);
    // Jobs already emailed are kept unless the request says otherwise. The jobs the person added by hand are in the
    // list like the others, so they are cleaned out with them.
    selection = { by: "age", days, keepEmailed: input.keepEmailed !== false, workflowIds: [...workflows.map((workflow) => workflow.id), MANUAL_WORKFLOW_ID] };
  }

  if (input.dryRun === true) {
    const { ids, busy } = await pickJobs(userId, selection);
    return Response.json({ count: ids.length, busy });
  }
  return Response.json(await deleteJobs(userId, selection));
}
