import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { getOutreachCollection, type OutreachDraft } from "@/lib/outreach";
import { choicesFor } from "@/features/campaigns/recipients";
import { currentReason } from "@/features/campaigns/send-limits";
import { jobAddresses } from "@/features/campaigns/server/recipients";
import { getContactedAddresses } from "@/features/campaigns/server/send-guard";
import { ownsUploadedFile } from "@/features/files/server/store";

/**
 * Where one draft stands, for a page that waits for it to be written: its state, and once it is written, its text and
 * the addresses it can go to. Only the person's own drafts are found.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs");
  if (refused) return refused;
  const { id } = await params;
  const draft = await (await getOutreachCollection()).findOne({ _id: id, userId: session.user.id });
  if (!draft) return Response.json({ error: "Draft not found." }, { status: 404 });

  // Only a written draft is reviewed, so only then are the choices looked up: a page waiting for it asks every 2 seconds.
  let choices: string[] = [];
  let emailed: string[] = [];
  if (draft.status === "drafted" && draft.kind === "follow_up") {
    choices = [draft.contactEmail];
  } else if (draft.status === "drafted") {
    const listed = await jobAddresses(session.user.id, [draft.jobId]).catch(() => new Map<string, string[]>());
    choices = choicesFor(listed.get(draft.jobId) ?? [], draft.contactEmail);
    const contacted = await getContactedAddresses(session.user.id);
    emailed = choices.filter((email) => contacted.has(email));
  }
  return Response.json({
    id: draft._id,
    status: draft.status,
    phase: draft.phase ?? null,
    subject: draft.subject ?? "",
    body: draft.body ?? "",
    // A draft held back while the app still had a daily limit keeps those words; they are not shown.
    error: currentReason(draft.error),
    contactEmail: draft.contactEmail,
    choices,
    emailed,
    attachment: draft.attachment ?? { type: "resume" },
  });
}

/**
 * Saves the person's edits to a draft: its text, its attachment and, when the job stores several HR addresses, which of
 * them it goes to. The address must be one of the job's (or the one the draft already has): it never comes from the
 * browser alone. A job has one draft, so any other unsent draft of the same job, written before that was so, is removed.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs");
  if (refused) return refused;
  const userId = session.user.id;
  const { id } = await params;
  const { subject, body, attachment: rawAttachment, contactEmail: rawContact } = await request.json() as { subject?: unknown; body?: unknown; attachment?: { type?: unknown; fileId?: unknown; fileName?: unknown }; contactEmail?: unknown };
  if (typeof subject !== "string" || !subject.trim() || typeof body !== "string" || !body.trim()) return Response.json({ error: "Subject and body are required." }, { status: 400 });
  if (rawContact !== undefined && typeof rawContact !== "string") return Response.json({ error: "Choose one of the job's HR emails." }, { status: 400 });

  // Only a file the user uploaded themselves can be attached.
  let attachment: OutreachDraft["attachment"] = { type: "resume" };
  if (rawAttachment?.type === "none") attachment = { type: "none" };
  if (rawAttachment?.type === "file") {
    if (typeof rawAttachment.fileId !== "string" || !await ownsUploadedFile(userId, rawAttachment.fileId)) {
      return Response.json({ error: "That attachment was not found. Upload it again." }, { status: 400 });
    }
    attachment = { type: "file", fileId: rawAttachment.fileId, fileName: String(rawAttachment.fileName ?? "file").slice(0, 200) };
  }

  const collection = await getOutreachCollection();
  const draft = await collection.findOne({ _id: id, userId, status: "drafted" });
  if (!draft) return Response.json({ error: "Draft not found or no longer editable." }, { status: 404 });

  const current = draft.contactEmail.trim().toLowerCase();
  const wanted = typeof rawContact === "string" ? rawContact.trim().toLowerCase() : current;
  const changed = wanted !== current;
  // A follow-up goes to whoever got the first email.
  if (changed && draft.kind === "follow_up") return Response.json({ error: "A follow-up goes to the address of the first email." }, { status: 400 });
  const hasJob = typeof draft.jobId === "string" && draft.jobId !== "" && draft.kind !== "follow_up";
  if (changed) {
    const others = hasJob ? await collection.find({ userId, jobId: draft.jobId, _id: { $ne: id }, kind: { $ne: "follow_up" }, status: "drafted" }).project<{ contactEmail: string }>({ contactEmail: 1 }).toArray() : [];
    const listed = hasJob ? (await jobAddresses(userId, [draft.jobId])).get(draft.jobId) ?? [] : [];
    if (!choicesFor(listed, current, others.map((other) => other.contactEmail)).includes(wanted)) {
      return Response.json({ error: "That address is not one of this job's HR emails." }, { status: 400 });
    }
  }

  // A held reason belongs to the address it was about, so a new address starts without one.
  const result = await collection.updateOne({ _id: id, userId, status: "drafted" }, { $set: { subject: subject.trim(), body: body.trim(), attachment, updatedAt: new Date(), ...(changed ? { contactEmail: wanted, error: "" } : {}) } });
  if (!result.matchedCount) return Response.json({ error: "Draft not found or no longer editable." }, { status: 404 });
  // An unsent draft that reached Gmail (it has a `sentAt`) is a record of a real email and is never removed.
  if (hasJob) await collection.deleteMany({ userId, jobId: draft.jobId, _id: { $ne: id }, kind: { $ne: "follow_up" }, status: "drafted", sentAt: { $exists: false } });
  return Response.json({ saved: true, contactEmail: wanted });
}
