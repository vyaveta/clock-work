import "server-only";
import prisma from "@/lib/db";
import { decrypt } from "@/lib/encryption";
import type { CredentialType } from "@/lib/generated/prisma/enums";

/** Returns the decrypted secret only if the credential belongs to the user and has the right type. */
export const getCredentialValue = async (id: string, userId: string, type: CredentialType) => {
    const credential = await prisma.credential.findFirst({
        where: { id, userId, type },
        select: { value: true },
    });
    return credential ? decrypt(credential.value) : null;
};
