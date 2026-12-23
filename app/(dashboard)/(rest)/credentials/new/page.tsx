import { NewCredential } from "@/features/credentials/components/new-credential";
import { requireAuth } from "@/lib/auth-utils";
import { getQueryClient, HydrateClient, trpc } from "@/trpc/server";
import type { Metadata } from "next"

export const metadata: Metadata = { title: "New credential" }

/** What its address can ask for is in newCredentialParams. */
const NewCredentialPage = async () => {
    await requireAuth();
    // Waited for: the page shows it right away, and has to be the same on the server and in the browser.
    await getQueryClient().prefetchQuery(trpc.credentials.owned.queryOptions());

    return <HydrateClient><NewCredential /></HydrateClient>;
};

export default NewCredentialPage;
