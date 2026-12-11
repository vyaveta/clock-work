import "server-only";
import { NextResponse } from "next/server";
import { getCredential } from "@/features/credentials/server/get-credential-value";
import { auth } from "@/lib/auth";
import { ModelListError, type AiModel } from "./models";
import type { AiProvider } from "./providers";

type Credential = NonNullable<Awaited<ReturnType<typeof getCredential>>>;

/** GET /api/<id>/models for a service whose list comes from the signed-in user's own credential. */
export const credentialModelsRoute = (provider: AiProvider, list: (credential: Credential) => Promise<AiModel[]>) =>
  async function GET(request: Request) {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return NextResponse.json({ error: "Sign in to list models" }, { status: 401 });

    const credentialId = new URL(request.url).searchParams.get("credentialId");
    if (!credentialId) return NextResponse.json({ error: "Choose a credential first" }, { status: 400 });

    try {
      const credential = await getCredential(credentialId, session.user.id, provider.credentialType);
      if (!credential) return NextResponse.json({ error: "This credential no longer exists" }, { status: 404 });
      return NextResponse.json({ models: await list(credential) });
    } catch (error) {
      const known = error instanceof ModelListError;
      return NextResponse.json({ error: known ? error.message : `Unable to load ${provider.label} models` }, { status: known ? error.status : 502 });
    }
  };
