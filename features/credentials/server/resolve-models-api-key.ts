import "server-only";
import { auth } from "@/lib/auth";
import type { CredentialType } from "@/lib/generated/prisma/enums";
import { getCredentialValue } from "./get-credential-value";

/**
 * With ?credentialId= the signed-in user's own key is used. Without it, the server
 * key is used (the job campaign page has no credential picker yet).
 */
export const resolveModelsApiKey = async (request: Request, type: CredentialType, serverKey?: string) => {
    const credentialId = new URL(request.url).searchParams.get("credentialId");
    if (!credentialId) return serverKey;

    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return undefined;

    return (await getCredentialValue(credentialId, session.user.id, type)) ?? undefined;
};
