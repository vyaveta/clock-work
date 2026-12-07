import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { inngest } from "@/inngest/client";
import { getOutreachCollection, listOutreachDrafts } from "@/lib/outreach";

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const drafts = await listOutreachDrafts(session.user.id);
  return Response.json(drafts.map(({ _id, userId: _userId, credentialId: _credentialId, ...draft }) => ({ id: _id, ...draft })));
}

/** Sends drafts the user reviewed; the saved subject and body are used as they are. */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { ids } = await request.json() as { ids?: unknown };
  if (!Array.isArray(ids) || !ids.length || !ids.every((id) => typeof id === "string")) return Response.json({ error: "Select prepared drafts to send." }, { status: 400 });
  const collection = await getOutreachCollection();
  // Claim the drafts first so a double click cannot queue the same email twice.
  const claimed = await collection.find({ _id: { $in: ids as string[] }, userId: session.user.id, status: "drafted" }).toArray();
  if (!claimed.length) return Response.json({ error: "No sendable drafts were selected." }, { status: 400 });
  await collection.updateMany({ _id: { $in: claimed.map((draft) => draft._id) }, status: "drafted" }, { $set: { status: "queued", updatedAt: new Date() } });
  await inngest.send(claimed.map((draft) => ({ name: "campaign/outreach.process", data: { id: draft._id, userId: session.user.id, mode: "send", reuseDraft: true } })));
  return Response.json({ queued: claimed.length });
}
