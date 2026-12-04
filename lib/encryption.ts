import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Changing the secret makes previously stored credentials unreadable.
const getKey = () => {
    const secret = process.env.CREDENTIAL_ENCRYPTION_KEY || process.env.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("CREDENTIAL_ENCRYPTION_KEY or BETTER_AUTH_SECRET must be set");
    return createHash("sha256").update(secret).digest();
};

/** AES-256-GCM, stored as base64 "iv.authTag.ciphertext". */
export const encrypt = (value: string) => {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
    const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64")).join(".");
};

export const decrypt = (payload: string) => {
    const [iv, tag, encrypted] = payload.split(".").map((part) => Buffer.from(part, "base64"));
    const decipher = createDecipheriv("aes-256-gcm", getKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
};
