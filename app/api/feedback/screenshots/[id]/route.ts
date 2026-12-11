import { headers } from "next/headers";
import { isAdmin } from "@/lib/account-policy";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";

/** One screenshot, for the person who sent it and for admins. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return new Response(null, { status: 401 });

  const { id } = await params;
  const screenshot = await prisma.feedbackScreenshot.findUnique({
    where: { id },
    select: { mimeType: true, content: true, feedback: { select: { userId: true } } },
  });
  // Someone else's screenshot looks the same as one that doesn't exist.
  if (!screenshot || (screenshot.feedback.userId !== session.user.id && !await isAdmin(session.user.id))) {
    return new Response(null, { status: 404 });
  }

  return new Response(new Uint8Array(screenshot.content), {
    headers: {
      "Content-Type": screenshot.mimeType,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
