import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { FollowUpError, requestFollowUp } from "@/features/campaigns/server/follow-ups";

/** Drafts a follow-up to an email that was sent. It waits on Review drafts; nothing is sent from here. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs");
  if (refused) return refused;
  const { id } = await params;
  try {
    return Response.json({ draftId: await requestFollowUp(session.user.id, id) });
  } catch (error) {
    if (error instanceof FollowUpError) return Response.json({ error: error.message }, { status: 409 });
    throw error;
  }
}
