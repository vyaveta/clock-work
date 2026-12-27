import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { CareerError } from "@/features/career/server/ai";
import { analyzeResume } from "@/features/career/server/analyze";

// Reading a resume takes a while on a slow model.
export const maxDuration = 60;

/**
 * Reads the person's uploaded resume with the AI they chose and answers with the details found, for the form to show.
 * Nothing is saved here.
 */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs/profile");
  if (refused) return refused;

  const input = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!input || typeof input !== "object" || Array.isArray(input)) return Response.json({ error: "Choose the AI first." }, { status: 400 });

  try {
    return Response.json(await analyzeResume(session.user.id, input));
  } catch (error) {
    if (error instanceof CareerError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
