import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getOutreachCollection, type OutreachDraft } from "@/lib/outreach";
import { ownsUploadedFile } from "@/features/files/server/store";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await params;
  const { subject, body, attachment: rawAttachment } = await request.json() as { subject?: unknown; body?: unknown; attachment?: { type?: unknown; fileId?: unknown; fileName?: unknown } };
  if (typeof subject !== "string" || !subject.trim() || typeof body !== "string" || !body.trim()) return Response.json({ error: "Subject and body are required." }, { status: 400 });

  // Only a file the user uploaded themselves can be attached.
  let attachment: OutreachDraft["attachment"] = { type: "resume" };
  if (rawAttachment?.type === "none") attachment = { type: "none" };
  if (rawAttachment?.type === "file") {
    if (typeof rawAttachment.fileId !== "string" || !await ownsUploadedFile(session.user.id, rawAttachment.fileId)) {
      return Response.json({ error: "That attachment was not found. Upload it again." }, { status: 400 });
    }
    attachment = { type: "file", fileId: rawAttachment.fileId, fileName: String(rawAttachment.fileName ?? "file").slice(0, 200) };
  }

  const result = await (await getOutreachCollection()).updateOne({ _id: id, userId: session.user.id, status: "drafted" }, { $set: { subject: subject.trim(), body: body.trim(), attachment, updatedAt: new Date() } });
  if (!result.matchedCount) return Response.json({ error: "Draft not found or no longer editable." }, { status: 404 });
  return Response.json({ saved: true });
}
