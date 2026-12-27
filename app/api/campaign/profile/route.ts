import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { refuseHidden } from "@/lib/page-access";
import { MAX_DO_NOT_CONTACT, mergeDoNotContact, parseProfile } from "@/features/campaigns/profile";
import { getCampaignProfile, saveCampaignProfile } from "@/features/campaigns/server/profile";

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs");
  if (refused) return refused;
  return Response.json(await getCampaignProfile(session.user.id));
}

export async function PUT(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const refused = await refuseHidden(session.user.id, "/campaigns/jobs");
  if (refused) return refused;
  const input = await request.json().catch(() => ({})) as Record<string, unknown>;
  const parsed = parseProfile(input);
  if ("error" in parsed) return Response.json({ error: parsed.error }, { status: 400 });
  let { profile } = parsed;
  // The list the form opened with, when it says so: addresses the app added since are kept.
  if (typeof input.doNotContactWas === "string") {
    const { doNotContact: saved } = await getCampaignProfile(session.user.id);
    const merged = mergeDoNotContact({ edited: profile.doNotContact, was: input.doNotContactWas, saved });
    profile = { ...profile, doNotContact: merged.slice(0, MAX_DO_NOT_CONTACT) };
  }
  await saveCampaignProfile(session.user.id, profile);
  return Response.json(profile);
}
