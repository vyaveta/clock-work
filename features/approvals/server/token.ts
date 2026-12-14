import "server-only";
import { createHash, randomBytes } from "node:crypto";

/** Only the hash is stored, so neither the database nor the run history can be used to answer a request. */
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function newToken() {
    const token = randomBytes(32).toString("base64url");
    return { token, hash: hashToken(token) };
}

/** Where the emailed link points. On localhost it only opens on the computer the app runs on. */
export const approvalUrl = (token: string) =>
    `${(process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "")}/approve/${token}`;
