import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { parseAnswerRequest } from "@/features/career/answer";
import { CareerError } from "@/features/career/server/ai";
import { writeAnswer } from "@/features/career/server/answer";

// A long answer from a slow model.
export const maxDuration = 60;

/**
 * Answers one question from a job portal, from the person's saved career details, with the AI they chose. The answer
 * is only shown to them: nothing is stored.
 */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs/profile");
  if (refused) return refused;

  const input = await request.json().catch(() => null) as Record<string, unknown> | null;
  const checked = parseAnswerRequest(input);
  if ("problem" in checked) return Response.json({ error: checked.problem.message, field: checked.problem.field }, { status: 400 });

  try {
    return Response.json(await writeAnswer(session.user.id, checked.request, input ?? {}));
  } catch (error) {
    if (error instanceof CareerError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
