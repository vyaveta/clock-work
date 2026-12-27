import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { parseAiChoice } from "@/features/campaigns/ai-choice";
import { checkManualJob } from "@/features/campaigns/manual-job";
import { addManualJob, ManualJobError } from "@/features/campaigns/server/manual-jobs";
import { QueueError, resolveQueue, runQueue, type ResolvedQueue } from "@/features/campaigns/server/queue-outreach";
import { hasMailServer } from "@/features/campaigns/server/send-guard";

/**
 * Adds a job the person found themselves (company, job description and HR address, plus optional details) to their
 * campaign list. With `write` (the AI to use) it also queues the email for the AI to write, as a draft: nothing is sent
 * from here. The draft is read, edited and sent from the same place as the others (see drafts/route.ts).
 */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs");
  if (refused) return refused;
  const userId = session.user.id;

  const input = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!input || typeof input !== "object" || Array.isArray(input)) return Response.json({ error: "Fill in the job details." }, { status: 400 });

  const checked = checkManualJob(input);
  if ("problem" in checked) return Response.json({ error: checked.problem.message, field: checked.problem.field }, { status: 400 });
  const { job } = checked;

  // The AI and the person's own details are checked before anything is saved, so a refused request leaves no job behind.
  let write: ResolvedQueue | undefined;
  if (input.write !== undefined && input.write !== null) {
    const wanted = (typeof input.write === "object" && !Array.isArray(input.write) ? input.write : {}) as { provider?: unknown; model?: unknown; credentialId?: unknown };
    const choice = parseAiChoice(wanted);
    if (!choice) return Response.json({ error: "Choose the AI that writes the email." }, { status: 400 });
    try {
      // A draft is written even if this address was emailed before: sending is what the repeat-contact rules hold back.
      write = await resolveQueue(userId, { jobIds: [], ...choice, mode: "prepare", credentialId: wanted.credentialId, includeEmailed: true });
    } catch (error) {
      if (error instanceof QueueError) return Response.json({ error: error.message }, { status: error.status });
      throw error;
    }
  }

  // An address whose domain takes no mail would only bounce.
  for (const email of job.emails) {
    const domain = email.slice(email.lastIndexOf("@") + 1);
    if (!await hasMailServer(domain)) return Response.json({ error: `${domain} cannot receive email. Check the address.`, field: "emails" }, { status: 400 });
  }

  let saved: { id: string; created: boolean };
  try {
    saved = await addManualJob(userId, job);
  } catch (error) {
    if (error instanceof ManualJobError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
  if (!write) return Response.json({ job: { id: saved.id }, created: saved.created });

  try {
    return Response.json({ job: { id: saved.id }, created: saved.created, ...await runQueue(userId, { ...write, jobIds: [saved.id] }) });
  } catch (error) {
    // The job is saved either way; only the writing could not be queued.
    if (error instanceof QueueError) return Response.json({ error: error.message, job: { id: saved.id } }, { status: error.status });
    throw error;
  }
}
