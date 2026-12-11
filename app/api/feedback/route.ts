import { headers } from "next/headers";
import { MAX_SCREENSHOT_BYTES, MAX_SCREENSHOTS } from "@/features/feedback/limits";
import { createFeedback, FeedbackError } from "@/features/feedback/server/create";
import { auth } from "@/lib/auth";

/** The screenshots at their largest, with room for the text. */
const MAX_REQUEST_BYTES = MAX_SCREENSHOTS * MAX_SCREENSHOT_BYTES + 100_000;

/** Send a bug report or suggestion. */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  // Refuse an oversized upload before reading it.
  if (Number(request.headers.get("content-length")) > MAX_REQUEST_BYTES) {
    return Response.json({ error: "The screenshots are too large." }, { status: 413 });
  }
  const form = await request.formData().catch(() => null);
  if (!form) return Response.json({ error: "The report couldn't be read. Try again." }, { status: 400 });

  try {
    return Response.json(await createFeedback(session.user.id, form), { status: 201 });
  } catch (error) {
    if (error instanceof FeedbackError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
