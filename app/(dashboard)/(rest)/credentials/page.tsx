import { CredentialsContainer, CredentialsError, CredentialsList, CredentialsLoading } from "@/features/credentials/components/credentials";
import { credentialsParamsLoader } from "@/features/credentials/server/params-loader";
import { prefetchCredentials } from "@/features/credentials/server/prefetch";
import { requireAuth } from "@/lib/auth-utils";
import { HydrateClient } from "@/trpc/server";
import type { SearchParams } from "nuqs/server";
import { Suspense } from "react";
import { ErrorBoundary } from "react-error-boundary";
import type { Metadata } from "next"

export const metadata: Metadata = { title: "Credentials" }

type Props = {
    searchParams: Promise<SearchParams>;
};

const Credentials = async ({ searchParams }: Props) => {
    await requireAuth();

    prefetchCredentials(await credentialsParamsLoader(searchParams));

    return (
        <HydrateClient>
            <CredentialsContainer>
                <ErrorBoundary fallback={<CredentialsError />}>
                    <Suspense fallback={<CredentialsLoading />}>
                        <CredentialsList />
                    </Suspense>
                </ErrorBoundary>
            </CredentialsContainer>
        </HydrateClient>
    );
};

export default Credentials;
