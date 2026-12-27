import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { restoreJobs } from "@/features/campaigns/server/delete-jobs";

/** Undo for a deletion: brings back the jobs that one request deleted, named by the `stamp` it returned. */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs");
  if (refused) return refused;

  const input = await request.json().catch(() => null) as { stamp?: unknown } | null;
  const stamp = typeof input?.stamp === "string" ? new Date(input.stamp) : null;
  if (!stamp || Number.isNaN(stamp.getTime())) return Response.json({ error: "Nothing to restore." }, { status: 400 });

  return Response.json({ restored: await restoreJobs(session.user.id, stamp) });
}
