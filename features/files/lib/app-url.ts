/**
 * True when `value` is an address that only works on this computer or its own network: localhost, 127.x,
 * 10.x, 192.168.x, 172.16-31.x, 169.254.x or a *.local name. Instagram and Facebook download a picture
 * from its link, so a link like that can never work for them.
 */
export function isLocalAddress(value: string | null | undefined) {
    try {
        const host = new URL(value ?? "").hostname.toLowerCase().replace(/^\[|\]$/g, "");
        return host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host === "::1" || host === "0.0.0.0"
            || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
    } catch {
        return false;
    }
}

/** True when `value` is an https address on the internet, not on this computer. */
export function isPublicUrl(value: string | null | undefined) {
    try {
        return new URL(value ?? "").protocol === "https:" && !isLocalAddress(value);
    } catch {
        return false;
    }
}
