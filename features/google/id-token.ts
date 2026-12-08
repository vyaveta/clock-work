import "server-only";

/** The address inside Google's ID token. It came from Google at sign-in and is stored with the account. */
export const emailFromIdToken = (idToken: string | null) => {
    try {
        const payload = JSON.parse(Buffer.from(idToken?.split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: unknown };
        return typeof payload.email === "string" ? payload.email : null;
    } catch {
        return null;
    }
};
