import { CredentialEditor } from "@/features/credentials/components/credential-form";
import { CredentialsError, CredentialsLoading } from "@/features/credentials/components/credentials";
import { prefetchCredential } from "@/features/credentials/server/prefetch";
import { requirePage } from "@/lib/page-access";
import { HydrateClient } from "@/trpc/server";
import { Suspense } from "react";
import { ErrorBoundary } from "react-error-boundary";
import type { Metadata } from "next"

export const metadata: Metadata = { title: "Credential" }

interface PageProps {
    params: Promise<{ credential_id: string }>;
}

const CredentialPage = async ({ params }: PageProps) => {
    await requirePage("/credentials");

    const { credential_id } = await params;
    prefetchCredential(credential_id);

    return (
        <HydrateClient>
            <ErrorBoundary fallback={<CredentialsError />}>
                <Suspense fallback={<CredentialsLoading />}>
                    <CredentialEditor id={credential_id} />
                </Suspense>
            </ErrorBoundary>
        </HydrateClient>
    );
};

export default CredentialPage;
