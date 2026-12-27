import { headers } from "next/headers";
import { ObjectId } from "mongodb";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { parseAiChoice } from "@/features/campaigns/ai-choice";
import { QueueError, queueOutreach } from "@/features/campaigns/server/queue-outreach";

/** Queues one background task per job: write a draft, or write and send. A job with several HR addresses gets one email. */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs");
  if (refused) return refused;
  const userId = session.user.id;

  const input = await request.json() as { jobIds?: unknown; provider?: unknown; model?: unknown; mode?: unknown; credentialId?: unknown; includeEmailed?: unknown };
  const ids = Array.isArray(input.jobIds) ? [...new Set(input.jobIds.filter((id): id is string => typeof id === "string" && ObjectId.isValid(id)))] : [];
  const choice = parseAiChoice(input);
  const mode = input.mode === "send" ? "send" : input.mode === "prepare" ? "prepare" : null;
  if (!ids.length || !choice || !mode) return Response.json({ error: "Select jobs, an AI model and an action." }, { status: 400 });

  try {
    const { queued, skipped, held, heldSummary, minutes } = await queueOutreach(userId, {
      jobIds: ids, ...choice, mode, credentialId: input.credentialId, includeEmailed: input.includeEmailed === true,
    });
    return Response.json({ queued, skipped, held, heldSummary, minutes });
  } catch (error) {
    if (error instanceof QueueError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
