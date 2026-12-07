import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { parseProfile } from "@/features/campaigns/profile";
import { getCampaignProfile, saveCampaignProfile } from "@/features/campaigns/server/profile";

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  return Response.json(await getCampaignProfile(session.user.id));
}

export async function PUT(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const parsed = parseProfile(await request.json().catch(() => ({})));
  if ("error" in parsed) return Response.json({ error: parsed.error }, { status: 400 });
  await saveCampaignProfile(session.user.id, parsed.profile);
  return Response.json(parsed.profile);
}
