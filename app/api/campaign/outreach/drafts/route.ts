import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { inngest } from "@/inngest/client";
import { getOutreachCollection, listOutreachDrafts } from "@/lib/outreach";
import { getContactedAddresses, getDoNotContact, getSendHistory } from "@/features/campaigns/server/send-guard";
import { addressReason, describeHeld, planSends } from "@/features/campaigns/send-limits";
import { MAX_DELETE } from "@/features/campaigns/draft-filter";

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs");
  if (refused) return refused;
  const drafts = await listOutreachDrafts(session.user.id);
  return Response.json(drafts.map(({ _id, userId: _userId, credentialId: _credentialId, ...draft }) => ({ id: _id, ...draft })));
}

/**
 * Sends drafts the user reviewed; the saved subject and body are used as they are.
 *
 * `anyway` is the user's choice to send past the repeat-contact rules for these drafts: an address that was already
 * emailed, and the limit per company. The Never email list still holds, and so does the spacing.
 */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs");
  if (refused) return refused;
  const userId = session.user.id;
  const { ids, anyway: sendAnyway } = await request.json() as { ids?: unknown; anyway?: unknown };
  if (!Array.isArray(ids) || !ids.length || !ids.every((id) => typeof id === "string")) return Response.json({ error: "Select prepared drafts to send." }, { status: 400 });
  const anyway = sendAnyway === true;
  const collection = await getOutreachCollection();
  const drafts = await collection.find({ _id: { $in: ids as string[] }, userId, status: "drafted" }).toArray();
  if (!drafts.length) return Response.json({ error: "No sendable drafts were selected." }, { status: 400 });

  const now = Date.now();
  // An address emailed long ago is outside the history window, but still counts as already emailed.
  const contacted = await getContactedAddresses(userId);
  // A follow-up goes to an address that was emailed before, which is the point of it.
  const candidates = drafts.map((draft) => ({ id: draft._id, email: draft.contactEmail, company: draft.company, again: draft.kind === "follow_up" }));
  const fresh = anyway ? candidates : candidates.filter((draft) => draft.again || !contacted.has(draft.email.toLowerCase()));
  const plan = planSends(fresh, await getSendHistory(userId, now), await getDoNotContact(userId), now, Math.random, { anyway });
  const held = [
    ...candidates.filter((draft) => !fresh.includes(draft)).map((draft) => ({ ...draft, code: "address" as const, reason: addressReason(draft.email) })),
    ...plan.held,
  ];

  // Held drafts stay drafts, with the reason, so they can be sent later.
  for (const draft of held) {
    await collection.updateOne({ _id: draft.id, userId, status: "drafted" }, { $set: { error: draft.reason, updatedAt: new Date(now) } });
  }
  const events = [];
  for (const draft of plan.accepted) {
    const queueId = crypto.randomUUID();
    // Claiming one at a time means a double click cannot queue the same email twice. The choice to send anyway
    // is kept on the draft for the sender, and cleared when the same draft is queued again without it.
    const claimed = await collection.updateOne({ _id: draft.id, userId, status: "drafted" }, {
      $set: { status: "queued", sendAt: new Date(draft.sendAt), queueId, error: "", updatedAt: new Date(now), ...(anyway ? { sendAnyway: true } : {}) },
      ...(anyway ? {} : { $unset: { sendAnyway: "" } }),
    });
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

/**
 * Deletes drafts the user chose on Review drafts. Only unsent drafts waiting for review are removed: a draft that is
 * queued, sending or sent is a real email and stays. The job itself is untouched, so it can be written again.
 */
export async function DELETE(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs");
  if (refused) return refused;
  const body = await request.json().catch(() => ({})) as { ids?: unknown };
  const ids = body.ids;
  if (!Array.isArray(ids) || !ids.length || !ids.every((id) => typeof id === "string" && id)) return Response.json({ error: "Select drafts to delete." }, { status: 400 });
  if (ids.length > MAX_DELETE) return Response.json({ error: `Delete at most ${MAX_DELETE} drafts at a time.` }, { status: 400 });
  const collection = await getOutreachCollection();
  const result = await collection.deleteMany({ _id: { $in: ids as string[] }, userId: session.user.id, status: "drafted", sentAt: { $exists: false } });
  return Response.json({ deleted: result.deletedCount });
}
