import { CredentialForm } from "@/features/credentials/components/credential-form";
import { requireAuth } from "@/lib/auth-utils";

const NewCredential = async () => {
    await requireAuth();

    return <CredentialForm />;
};

export default NewCredential;
