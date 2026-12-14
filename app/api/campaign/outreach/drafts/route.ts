import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { inngest } from "@/inngest/client";
import { getOutreachCollection, listOutreachDrafts } from "@/lib/outreach";
import { getContactedAddresses, getDoNotContact, getSendHistory } from "@/features/campaigns/server/send-guard";
import { describeHeld, planSends } from "@/features/campaigns/send-limits";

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
  const userId = session.user.id;
  const { ids } = await request.json() as { ids?: unknown };
  if (!Array.isArray(ids) || !ids.length || !ids.every((id) => typeof id === "string")) return Response.json({ error: "Select prepared drafts to send." }, { status: 400 });
  const collection = await getOutreachCollection();
  const drafts = await collection.find({ _id: { $in: ids as string[] }, userId, status: "drafted" }).toArray();
  if (!drafts.length) return Response.json({ error: "No sendable drafts were selected." }, { status: 400 });

  const now = Date.now();
  // An address emailed long ago is outside the history window, but still counts as already emailed.
  const contacted = await getContactedAddresses(userId);
  const candidates = drafts.map((draft) => ({ id: draft._id, email: draft.contactEmail, company: draft.company }));
  const fresh = candidates.filter((draft) => !contacted.has(draft.email.toLowerCase()));
  const plan = planSends(fresh, await getSendHistory(userId, now), await getDoNotContact(userId), now);
  const held = [
    ...candidates.filter((draft) => !fresh.includes(draft)).map((draft) => ({ ...draft, code: "address" as const, reason: `${draft.email} was already emailed.` })),
    ...plan.held,
  ];

  // Held drafts stay drafts, with the reason, so they can be sent later.
  for (const draft of held) {
    await collection.updateOne({ _id: draft.id, userId, status: "drafted" }, { $set: { error: draft.reason, updatedAt: new Date(now) } });
  }
  const events = [];
  for (const draft of plan.accepted) {
    const queueId = crypto.randomUUID();
    // Claiming one at a time means a double click cannot queue the same email twice.
    const claimed = await collection.updateOne({ _id: draft.id, userId, status: "drafted" }, { $set: { status: "queued", sendAt: new Date(draft.sendAt), queueId, error: "", updatedAt: new Date(now) } });
    if (claimed.matchedCount) events.push({ name: "campaign/outreach.process", data: { id: draft.id, userId, mode: "send", reuseDraft: true, queueId } });
  }
  if (events.length) await inngest.send(events);
  const last = plan.accepted.at(-1)?.sendAt;
  return Response.json({
    queued: events.length,
    queuedIds: events.map((event) => event.data.id),
    held: held.map(({ id, reason }) => ({ id, reason })),
    heldSummary: describeHeld(held),
    minutes: last ? Math.ceil((last - now) / 60_000) : 0,
  });
}
