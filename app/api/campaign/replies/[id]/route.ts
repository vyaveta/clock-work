import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { parseChoice } from "@/features/campaigns/replies";
import { chooseOutcome } from "@/features/campaigns/server/reply-outcome";

/** Notes what an email came to, as the person says: it was a phone call, or the app read the answer wrong. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs");
  if (refused) return refused;
  const { id } = await params;
  const choice = parseChoice((await request.json().catch(() => ({})) as { outcome?: unknown }).outcome);
  if (!choice) return Response.json({ error: "Choose what happened." }, { status: 400 });
  if (!await chooseOutcome(session.user.id, id, choice)) return Response.json({ error: "That email was not found." }, { status: 404 });
  return Response.json({ outcome: choice });
}
