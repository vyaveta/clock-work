import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { parseFollowUpDays } from "@/features/campaigns/replies";
import { checkReplies, nextCheckDelay } from "@/features/campaigns/server/reply-check";
import { armReplyCheck, replyMailbox, saveReplySettings } from "@/features/campaigns/server/reply-watch";

/** Turns looking for answers on or off, and sets after how many days a follow-up is drafted (0 for never). */
export async function PUT(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs");
  if (refused) return refused;
  const input = await request.json().catch(() => ({})) as { on?: unknown; followUpDays?: unknown };
  const followUpDays = parseFollowUpDays(input.followUpDays);
  if (typeof input.on !== "boolean" || followUpDays === null) return Response.json({ error: "Choose whether to look for replies and when to follow up." }, { status: 400 });
  if (input.on && !(await replyMailbox(session.user.id)).ready) {
    return Response.json({ error: "Allow the app to read your mail first." }, { status: 400 });
  }
  await saveReplySettings(session.user.id, { on: input.on, followUpDays });
  return Response.json({ on: input.on, followUpDays });
}

/** Looks for answers now, and makes sure the checks in the background go on. */
export async function POST() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs");
  if (refused) return refused;
  const result = await checkReplies(session.user.id);
  const delay = nextCheckDelay(result, Date.now());
  if (delay !== null) await armReplyCheck(session.user.id, delay);
  if (result.state === "failed") return Response.json({ error: result.error }, { status: 502 });
  if (result.state === "off") return Response.json({ error: "Looking for replies is turned off." }, { status: 409 });
  if (result.state === "busy") return Response.json({ busy: true });
  return Response.json({ found: result.found, followUps: result.followUps, more: result.more });
}
