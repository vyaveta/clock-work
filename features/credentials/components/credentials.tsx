"use client"

import React, { Suspense } from "react";
import { useRouter } from "next/navigation";
import { ErrorBoundary } from "react-error-boundary";
import { formatDistanceToNow } from "date-fns";
import type { inferRouterOutputs } from "@trpc/server";
import {
    EmptyView, EntityContainer, EntityHeader, EntityItem, EntityList,
    EntityPagination, EntitySearch, ErrorView, LoadingView,
} from "@/components/layout/entity-components";
import { useEntitySearch } from "@/hooks/use-entity-search";
import type { AppRouter } from "@/trpc/routers/_app";
import { useRemoveCredential, useSuspenseCredentials } from "../hooks/use-credentials";
import { useCredentialsParams } from "../hooks/use-credentials-params";
import { CREDENTIAL_TYPES } from "../credential-types";
import { CredentialLogo } from "./credential-logo";

type CredentialListItem = inferRouterOutputs<AppRouter>["credentials"]["getMany"]["items"][number];

const CredentialsEmpty = () => {
    const router = useRouter();

    return (
        <EmptyView
            onNew={() => router.push("/credentials/new")}
            newButtonLabel="Add Credential"
            message="No credentials found. Add an API key to use it in your AI nodes."
        />
    );
};

const CredentialItem = ({ data }: { data: CredentialListItem }) => {
    const removeCredential = useRemoveCredential();

    return (
        <EntityItem
            href={`/credentials/${data.id}`}
            title={data.name}
            subtitle={
                <>
                    {CREDENTIAL_TYPES[data.type].label} &bull; Updated {formatDistanceToNow(data.updatedAt, { addSuffix: true })}
                    {" "}&bull; Created {formatDistanceToNow(data.createdAt, { addSuffix: true })}
                </>
            }
            image={
                <div className="flex size-6 items-center justify-center md:size-8">
                    <CredentialLogo type={data.type} />
                </div>
            }
            onRemove={() => removeCredential.mutate({ id: data.id })}
            isRemoving={removeCredential.isPending}
        />
    );
};

export const CredentialsList = () => {
    const credentials = useSuspenseCredentials();

    return (
        <EntityList
            items={credentials.data.items}
            getKey={(credential) => credential.id}
            emptyView={<CredentialsEmpty />}
            renderItem={(credential) => <CredentialItem data={credential} />}
        />
    );
};

const CredentialsSearch = () => {
    const [params, setParams] = useCredentialsParams();
    const { searchValue, setSearchChange } = useEntitySearch({ params, setParams });

    return <EntitySearch value={searchValue} onChange={setSearchChange} placeholder="Search credentials..." />;
};

const CredentialsPaginationInner = () => {
    const credentials = useSuspenseCredentials();
    const [params, setParams] = useCredentialsParams();

    return (
        <EntityPagination
            page={params.page}
            totalPages={credentials.data.totalPages}
            onPageChange={(page) => setParams({ ...params, page })}
            disabled={credentials.isFetching}
        />
    );
};

export const CredentialsContainer = ({ children }: { children: React.ReactNode }) => (
    <EntityContainer
        header={
            <EntityHeader
                title="Credentials"
                description="Create and manage your API keys"
                newButtonHref="/credentials/new"
                newButtonLabel="New Credential"
            />
        }
        search={<CredentialsSearch />}
        pagination={
            <ErrorBoundary fallback={null}>
                <Suspense fallback={null}>
                    <CredentialsPaginationInner />
                </Suspense>
            </ErrorBoundary>
        }
    >
        {children}
    </EntityContainer>
);

export const CredentialsLoading = () => <LoadingView message="Loading credentials..." />;
export const CredentialsError = () => <ErrorView message="Failed to load credentials" />;
