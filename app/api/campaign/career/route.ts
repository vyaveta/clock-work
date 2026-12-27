import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { cleanCareer } from "@/features/career/profile";
import { saveCareer } from "@/features/career/server/store";

/**
 * Saves the signed-in person's career profile (their details, as the form sends them). It is cleaned first, and
 * anything that does not fit the rules is refused with the field it is in, so nothing is cut without telling them.
 * The key skills are the ones that show on the person's public profile.
 */
export async function PUT(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs/profile");
  if (refused) return refused;

  const input = await request.json().catch(() => null) as unknown;
  if (!input || typeof input !== "object" || Array.isArray(input)) return Response.json({ error: "Fill in your details." }, { status: 400 });

  const { career, problems } = cleanCareer(input);
  if (problems.length) return Response.json({ error: problems[0].message, field: problems[0].field }, { status: 400 });

  await saveCareer(session.user.id, career);
  return Response.json({ career });
}
