import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getOutreachCollection } from "@/lib/outreach";

/** Stops every email that is still waiting to go out. Written ones go back to the drafts. */
export async function POST() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const collection = await getOutreachCollection();
  // "sendAt" leaves alone the tasks that only write drafts.
  const waiting = { userId: session.user.id, status: "queued" as const, sendAt: { $exists: true } };
  // Not written yet, so there is nothing to keep.
  const removed = await collection.deleteMany({ ...waiting, body: { $exists: false } });
  const kept = await collection.updateMany(waiting, { $set: { status: "drafted", error: "", updatedAt: new Date() }, $unset: { sendAt: "", queueId: "" } });
  return Response.json({ stopped: removed.deletedCount + kept.modifiedCount, drafts: kept.modifiedCount });
}
