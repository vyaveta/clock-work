import "server-only";
import prisma from "@/lib/db";
import { decrypt } from "@/lib/encryption";
import type { CredentialType } from "@/lib/generated/prisma/enums";
import { readDetails } from "../credential-types";

/** Returns the decrypted secret only if the credential belongs to the user and has the right type. */
export const getCredentialValue = async (id: string, userId: string, type: CredentialType) => {
    const credential = await prisma.credential.findFirst({
        where: { id, userId, type },
        select: { value: true },
    });
    return credential ? decrypt(credential.value) : null;
};

/** The same, with what is saved beside the secret (Cloudflare's account ID). */
export const getCredential = async (id: string, userId: string, type: CredentialType) => {
    const credential = await prisma.credential.findFirst({
        where: { id, userId, type },
        select: { value: true, details: true },
    });
    return credential ? { value: decrypt(credential.value), details: readDetails(credential.details) } : null;
};
