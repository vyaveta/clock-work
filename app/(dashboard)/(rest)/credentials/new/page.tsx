import { CredentialForm } from "@/features/credentials/components/credential-form";
import { isCredentialType } from "@/features/credentials/credential-types";
import { requireAuth } from "@/lib/auth-utils";
import type { Metadata } from "next"

export const metadata: Metadata = { title: "New credential" }

type Props = {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

/** ?type= picks the kind of credential; ?from=step means a step's "Add" link opened this tab. */
const NewCredential = async ({ searchParams }: Props) => {
    await requireAuth();
    const { type, from } = await searchParams;

    return <CredentialForm initialType={isCredentialType(type) ? type : undefined} fromStep={from === "step"} />;
};

export default NewCredential;
