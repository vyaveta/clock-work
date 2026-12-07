import { headers } from "next/headers";
import { ObjectId } from "mongodb";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import { getMongoDatabase } from "@/lib/mongodb";
import { inngest } from "@/inngest/client";
import { outreachId, getOutreachCollection } from "@/lib/outreach";
import { getCampaignProfile } from "@/features/campaigns/server/profile";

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
  const jobs = await db.collection("matched_jobs").find({ _id: { $in: ids.map((id) => new ObjectId(id)) }, userId, hrEmails: { $exists: true, $ne: [] } }).toArray();
  if (!jobs.length) return Response.json({ error: "None of the selected jobs has an HR email." }, { status: 400 });

  const drafts = await getOutreachCollection();
  // Never email the same address twice, even for a different job at the same company.
  const contacted = new Set((await drafts.find({ userId, status: { $in: ["queued", "sending", "sent"] } }).project<{ contactEmail: string }>({ contactEmail: 1 }).toArray())
    .map((draft) => draft.contactEmail.toLowerCase()));

  const events = [];
  let skipped = 0;
  const now = new Date();
  for (const job of jobs) {
    for (const email of [...new Set((job.hrEmails as string[]).map((value) => value.toLowerCase()))]) {
      if (contacted.has(email)) { skipped++; continue; }
      contacted.add(email);
      const id = outreachId(userId, String(job._id), email);
      await drafts.updateOne({ _id: id }, {
        $set: {
          userId, jobId: String(job._id), contactEmail: email, jobTitle: job.title, company: job.company, jobUrl: job.url,
          provider, model, credentialId, status: "queued", error: "", updatedAt: now,
        },
        $setOnInsert: { createdAt: now },
      }, { upsert: true });
      events.push({ name: "campaign/outreach.process", data: { id, userId, mode } });
    }
  }
  if (events.length) await inngest.send(events);
  return Response.json({ queued: events.length, skipped });
}
