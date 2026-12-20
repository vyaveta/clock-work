import { headers } from "next/headers";
import { ObjectId } from "mongodb";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import { getMongoDatabase } from "@/lib/mongodb";
import { inngest } from "@/inngest/client";
import { outreachId, getOutreachCollection } from "@/lib/outreach";
import { getCampaignProfile } from "@/features/campaigns/server/profile";
import { getContactedAddresses, getDoNotContact, getSendHistory } from "@/features/campaigns/server/send-guard";
import { blockedBy, describeHeld, planSends, type Block } from "@/features/campaigns/send-limits";

/** Queues one background task per job and HR address: write a draft, or write and send. */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const userId = session.user.id;

  const input = await request.json() as { jobIds?: unknown; provider?: unknown; model?: unknown; mode?: unknown; credentialId?: unknown };
  const ids = Array.isArray(input.jobIds) ? [...new Set(input.jobIds.filter((id): id is string => typeof id === "string" && ObjectId.isValid(id)))] : [];
  const provider = input.provider === "groq" ? "groq" : input.provider === "gemini" ? "gemini" : null;
  const model = typeof input.model === "string" && /^[a-zA-Z0-9._/-]{1,120}$/.test(input.model) ? input.model : null;
  const mode = input.mode === "send" ? "send" : input.mode === "prepare" ? "prepare" : null;
  if (!ids.length || !provider || !model || !mode) return Response.json({ error: "Select jobs, an AI model and an action." }, { status: 400 });

  // A chosen credential must be the user's own and match the provider.
  let credentialId: string | undefined;
  if (typeof input.credentialId === "string" && input.credentialId) {
    const owned = await prisma.credential.findFirst({ where: { id: input.credentialId, userId, type: provider === "gemini" ? "GEMINI" : "GROQ" }, select: { id: true } });
    if (!owned) return Response.json({ error: "That AI credential was not found." }, { status: 400 });
    credentialId = owned.id;
  }
  if (!(await getCampaignProfile(userId)).name) return Response.json({ error: "Add your name in Your details first." }, { status: 400 });
  if (mode === "send" && !await prisma.resumeAsset.findUnique({ where: { userId }, select: { id: true } })) {
    return Response.json({ error: "Upload your resume before sending." }, { status: 400 });
  }

  const db = await getMongoDatabase();
  // A job deleted from the list (in another tab, say) is not emailed.
  const jobs = await db.collection("matched_jobs").find({ _id: { $in: ids.map((id) => new ObjectId(id)) }, userId, deletedAt: null, hrEmails: { $exists: true, $ne: [] } }).toArray();
  if (!jobs.length) return Response.json({ error: "None of the selected jobs has an HR email." }, { status: 400 });

  const drafts = await getOutreachCollection();
  // Never email the same address twice, even for a different job at the same company.
  const contacted = await getContactedAddresses(userId);
  const candidates = [];
  let skipped = 0;
  for (const job of jobs) {
    for (const email of [...new Set((job.hrEmails as string[]).map((value) => value.toLowerCase()))]) {
      if (contacted.has(email)) { skipped++; continue; }
      contacted.add(email);
      candidates.push({ email, company: job.company as string, job });
    }
  }

  const now = Date.now();
  const doNotContact = await getDoNotContact(userId);
  // Writing a draft sends nothing, so only the "Never email" list applies to it; the limits apply when sending.
  const plan: { accepted: ((typeof candidates)[number] & { sendAt?: number })[]; held: Pick<Block, "code">[] } = mode === "send"
    ? planSends(candidates, await getSendHistory(userId, now), doNotContact, now)
    : {
      accepted: candidates.filter((candidate) => !blockedBy(doNotContact, candidate)),
      held: candidates.filter((candidate) => blockedBy(doNotContact, candidate)).map(() => ({ code: "blocked" as const })),
    };

  const events = [];
  // One id for this press of the button, so the campaign page can list what it queued and how far each has got.
  const batchId = crypto.randomUUID();
  for (const [place, { email, job, sendAt }] of plan.accepted.entries()) {
    const id = outreachId(userId, String(job._id), email);
    const queueId = crypto.randomUUID();
    await drafts.updateOne({ _id: id }, {
      $set: {
        userId, jobId: String(job._id), contactEmail: email, jobTitle: job.title, company: job.company, jobUrl: job.url,
        provider, model, credentialId, status: "queued", queueId, error: "", updatedAt: new Date(now),
        batchId, task: mode, queuedAt: new Date(now), queueOrder: place, phase: "waiting",
        ...(sendAt ? { sendAt: new Date(sendAt) } : {}),
      },
      // A queueing from here never carries an earlier "Send anyway": only the drafts page makes that choice.
      $unset: { sendAnyway: "", ...(sendAt ? {} : { sendAt: "" }) },
      $setOnInsert: { createdAt: new Date(now) },
    }, { upsert: true });
    events.push({ name: "campaign/outreach.process", data: { id, userId, mode, queueId } });
  }
  if (events.length) await inngest.send(events);
  const last = plan.accepted.at(-1)?.sendAt;
  return Response.json({
    queued: events.length,
    skipped,
    held: plan.held.length,
    heldSummary: describeHeld(plan.held),
    /** Minutes until the last one is due, so the page can say how long it takes. */
    minutes: last ? Math.ceil((last - now) / 60_000) : 0,
  });
}
