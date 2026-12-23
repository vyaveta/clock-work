import "server-only";

import dns, { type LookupAddress } from "node:dns";
import http, { type IncomingHttpHeaders, type IncomingMessage } from "node:http";
import https from "node:https";
import { BlockList, isIPv4, isIPv6, type LookupFunction } from "node:net";
import { promisify } from "node:util";
import zlib from "node:zlib";

/*
 * Fetching addresses that users type, without letting them reach this server's own network (SSRF).
 *
 * - Only http(s), common web ports, no user:password@ and no internal host names.
 * - Every address a host name resolves to must be public. The check runs inside the
 *   connection's own DNS lookup, so the address checked is the address connected to
 *   (a host cannot answer "public" to the check and "private" to the connection).
 * - Redirects are followed by hand, and every hop is checked again.
 * - Size and time are capped, including after decompression.
 */

const ALLOWED_PORTS = new Set([80, 443, 8080, 8443]);
const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".intranet", ".lan", ".home", ".corp", ".home.arpa"];
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_REDIRECTS = 5;
export const USER_AGENT = "Mozilla/5.0 (compatible; ClockWork-RSS/1.0)";

/** The address is not allowed (private network, odd port, not http). Retrying will not help. */
export class UnsafeUrlError extends Error {
    readonly unsafe = true;
    constructor(message: string) {
        super(message);
        this.name = "UnsafeUrlError";
    }
}

/** The site could not be fetched. `transient` errors may work on a later try. */
export class SafeFetchError extends Error {
    readonly status?: number;
    readonly transient: boolean;
    /** From a Retry-After header, for 429 and 503 answers. */
    readonly retryAfterMs?: number;
    constructor(message: string, options: { status?: number; transient: boolean; retryAfterMs?: number; cause?: unknown }) {
        super(message, { cause: options.cause });
        this.name = "SafeFetchError";
        this.status = options.status;
        this.transient = options.transient;
        this.retryAfterMs = options.retryAfterMs;
    }
}

// Everything that is not the public internet. IPv6 is also limited to 2000::/3 below.
const privateV4 = new BlockList();
for (const [network, prefix] of [
    ["0.0.0.0", 8], // "this" network
    ["10.0.0.0", 8], // private
    ["100.64.0.0", 10], // carrier-grade NAT
    ["127.0.0.0", 8], // loopback
    ["169.254.0.0", 16], // link-local, including cloud metadata (169.254.169.254)
    ["172.16.0.0", 12], // private
    ["192.0.0.0", 24], // protocol assignments
    ["192.0.2.0", 24], // documentation
    ["192.88.99.0", 24], // 6to4 relay
    ["192.168.0.0", 16], // private
    ["198.18.0.0", 15], // benchmarking
    ["198.51.100.0", 24], // documentation
    ["203.0.113.0", 24], // documentation
    ["224.0.0.0", 4], // multicast
    ["240.0.0.0", 4], // reserved and broadcast
] as const) privateV4.addSubnet(network, prefix, "ipv4");

const privateV6 = new BlockList();
for (const [network, prefix] of [
    ["2001::", 23], // protocol assignments, including Teredo tunnels
    ["2001:db8::", 32], // documentation
    ["2002::", 16], // 6to4 tunnels to any IPv4 address
    ["3fff::", 20], // documentation
] as const) privateV6.addSubnet(network, prefix, "ipv6");

/** The eight 16-bit groups of a valid IPv6 address. */
function ipv6Groups(address: string) {
    const text = address.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_, a, b, c, d) =>
        `${((Number(a) << 8) | Number(b)).toString(16)}:${((Number(c) << 8) | Number(d)).toString(16)}`);
    const [head, tail] = text.split("::");
    const left = head ? head.split(":") : [];
    const right = tail ? tail.split(":") : [];
    const zeros = text.includes("::") ? 8 - left.length - right.length : 0;
    return [...left, ...Array<string>(zeros).fill("0"), ...right].map((group) => parseInt(group, 16));
}

/** True only for addresses on the public internet. */
export function isPublicAddress(input: string): boolean {
    const address = input.replace(/^\[|\]$/g, "").split("%")[0];
    if (isIPv4(address)) return !privateV4.check(address, "ipv4");
    if (!isIPv6(address)) return false;
    const groups = ipv6Groups(address);
    if (groups.length !== 8 || groups.some(Number.isNaN)) return false;
    const v4 = () => `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`;
    // IPv4-mapped (::ffff:a.b.c.d) and NAT64 (64:ff9b::a.b.c.d) reach an IPv4 address: check that one.
    if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) return isPublicAddress(v4());
    if (groups[0] === 0x64 && groups[1] === 0xff9b && groups.slice(2, 6).every((group) => group === 0)) return isPublicAddress(v4());
    // Loopback, link-local, unique-local, multicast and the rest all sit outside 2000::/3.
    if ((groups[0] & 0xe000) !== 0x2000) return false;
    return !privateV6.check(address, "ipv6");
}

/** Checks an address before fetching it. Returns the parsed URL; throws UnsafeUrlError. */
export function checkPublicUrl(input: string | URL): URL {
    let url: URL;
    try {
        url = new URL(input);
    } catch {
        throw new UnsafeUrlError(`"${String(input).slice(0, 200)}" is not a web address. Use a full address like https://example.com/feed.`);
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new UnsafeUrlError(`Only http and https addresses can be fetched, not ${url.protocol.replace(":", "")}.`);
    if (url.username || url.password) throw new UnsafeUrlError("Addresses with a user name or password in them are not allowed.");
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    // No DNS lookup happens for an IP address, so it is checked here. Host names are
    // checked again, address by address, when the connection looks them up.
    const internal = host.startsWith("[") || isIPv4(host)
        ? !isPublicAddress(host)
        : !host.includes(".") || host === "localhost" || BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix));
    if (internal) throw new UnsafeUrlError(`${url.hostname} is a private or internal address.`);

    const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
    if (!ALLOWED_PORTS.has(port)) throw new UnsafeUrlError(`Port ${port} is not allowed. Use an address on port 80, 443, 8080 or 8443.`);
    return url;
}

/** dns.lookup that refuses host names pointing at a private address. Used by the connection itself. */
const safeLookup = ((hostname, options, callback) => {
    dns.lookup(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
        if (error) return callback(error, "", 4);
        const blocked = addresses.find((entry) => !isPublicAddress(entry.address));
        if (blocked || !addresses.length) {
            return callback(new UnsafeUrlError(`${hostname} points to a private or internal address${blocked ? ` (${blocked.address})` : ""}.`), "", 4);
        }
        if (options.all) return callback(null, addresses);
        callback(null, addresses[0].address, addresses[0].family);
    });
}) as LookupFunction;

// Own agents without keep-alive, so no socket opened by other code is ever reused here.
const httpAgent = new http.Agent({ keepAlive: false });
const httpsAgent = new https.Agent({ keepAlive: false });

export type SafeFetchOptions = {
    headers?: Record<string, string | undefined>;
    timeoutMs?: number;
    maxBytes?: number;
    maxRedirects?: number;
    /**
     * Reads only this many bytes from the start and hangs up, however big the file is (`maxBytes` does not refuse it):
     * enough to tell what a picture or a video is without downloading it. The site is asked for that part only, and not
     * to compress it.
     */
    onlyFirst?: number;
};

export type SafeFetchResponse = {
    /** 2xx, or 304 when a conditional request found nothing new. */
    status: number;
    /** The address that answered, after redirects. */
    url: string;
    headers: IncomingHttpHeaders;
    /** Decompressed body; empty for 304. */
    body: Buffer;
    /** Media type without parameters, lower case, e.g. "application/rss+xml". */
    contentType: string;
};

export const headerValue = (headers: IncomingHttpHeaders, name: string) => {
    const value = headers[name.toLowerCase()];
    return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
};

/** Milliseconds from a Retry-After value (seconds or a date). */
export function parseRetryAfter(value: string | undefined, now = Date.now()) {
    if (!value) return undefined;
    if (/^\d+$/.test(value.trim())) return Number(value.trim()) * 1000;
    const date = Date.parse(value);
    return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

/** What the response says about caching: validators for the next request and how long it stays fresh. */
export function cacheHints(headers: IncomingHttpHeaders, now = Date.now()) {
    const cacheControl = headerValue(headers, "cache-control")?.toLowerCase() ?? "";
    let freshForMs: number | undefined;
    if (/(?:^|[,\s])(?:no-store|no-cache)\b/.test(cacheControl)) {
        freshForMs = 0;
    } else {
        const maxAge = cacheControl.match(/(?:^|[,\s])max-age\s*=\s*"?(\d+)/);
        if (maxAge) {
            freshForMs = Number(maxAge[1]) * 1000;
        } else {
            const expires = headerValue(headers, "expires");
            if (expires) {
                const expiresAt = Date.parse(expires);
                const sentAt = Date.parse(headerValue(headers, "date") ?? "");
                freshForMs = Number.isNaN(expiresAt) ? 0 : Math.max(0, expiresAt - (Number.isNaN(sentAt) ? now : sentAt));
            }
        }
        const age = Number(headerValue(headers, "age"));
        if (freshForMs !== undefined && age > 0) freshForMs = Math.max(0, freshForMs - age * 1000);
    }
    return {
        etag: headerValue(headers, "etag"),
        lastModified: headerValue(headers, "last-modified"),
        freshForMs,
        retryAfterMs: parseRetryAfter(headerValue(headers, "retry-after"), now),
    };
}

const statusMessage = (status: number) =>
    status === 401 || status === 403 ? `The site refused access (${status}).`
        : status === 404 ? "Nothing was found at this address (404)."
            : status === 410 ? "This address was removed by the site (410)."
                : status === 429 ? "The site asked to slow down (429)."
                    : status >= 500 ? `The site had a problem (${status}).`
                        : `The site answered with status ${status}.`;

const networkMessage = (error: NodeJS.ErrnoException, host: string, timeoutMs: number) => {
    const code = error.code ?? "";
    if (error.name === "AbortError" || code === "ABORT_ERR" || code === "ETIMEDOUT") return { message: `${host} did not answer within ${Math.round(timeoutMs / 1000)} seconds.`, transient: true };
    if (code === "ENOTFOUND") return { message: `Could not find ${host}. Check the address.`, transient: false };
    if (code === "EAI_AGAIN") return { message: `Could not look up ${host} right now.`, transient: true };
    if (code === "ECONNREFUSED") return { message: `${host} refused the connection.`, transient: true };
    if (code === "ECONNRESET" || code === "EPIPE" || /socket hang up|aborted/i.test(error.message)) return { message: `${host} closed the connection early.`, transient: true };
    if (/CERT|SSL|TLS|SELF_SIGNED/i.test(code)) return { message: `${host} has an invalid security certificate.`, transient: false };
    return { message: `Could not reach ${host}: ${error.message}`, transient: true };
};

/** The first UnsafeUrlError in an error, its cause or an AggregateError (happy-eyeballs connects wrap errors). */
function findUnsafe(error: unknown): UnsafeUrlError | undefined {
    if (error instanceof UnsafeUrlError) return error;
    if (error instanceof AggregateError) return error.errors.map(findUnsafe).find(Boolean);
    if (error instanceof Error && error.cause) return findUnsafe(error.cause);
    return undefined;
}

function send(url: URL, headers: Record<string, string>, signal: AbortSignal) {
    return new Promise<IncomingMessage>((resolve, reject) => {
        const secure = url.protocol === "https:";
        const request = (secure ? https : http).request(url, {
            method: "GET",
            headers,
            agent: secure ? httpsAgent : httpAgent,
            lookup: safeLookup,
            signal,
        }, (response) => {
            // Belt and braces: the address actually connected to must be public too.
            const remote = response.socket.remoteAddress;
            if (remote && !isPublicAddress(remote)) {
                response.destroy();
                reject(new UnsafeUrlError(`${url.hostname} points to a private or internal address (${remote}).`));
                return;
            }
            resolve(response);
        });
        request.on("error", reject);
        request.end();
    });
}

const sizeText = (bytes: number) => (bytes >= 1024 * 1024 ? `${Math.round(bytes / 1024 / 1024)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

async function readBody(response: IncomingMessage, maxBytes: number) {
    const tooLarge = () => new SafeFetchError(`The response is larger than ${sizeText(maxBytes)}.`, { transient: false });
    if (Number(response.headers["content-length"]) > maxBytes) {
        response.destroy();
        throw tooLarge();
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of response) {
        size += (chunk as Buffer).length;
        if (size > maxBytes) {
            response.destroy();
            throw tooLarge();
        }
        chunks.push(chunk as Buffer);
    }
    return Buffer.concat(chunks, size);
}

/** The first `bytes` of a body. Leaving the loop closes the connection, so the rest is never downloaded. */
async function readStart(response: IncomingMessage, bytes: number) {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of response) {
        chunks.push(chunk as Buffer);
        size += (chunk as Buffer).length;
        if (size >= bytes) break;
    }
    return Buffer.concat(chunks, size).subarray(0, bytes);
}

const gunzip = promisify(zlib.gunzip);
const inflate = promisify(zlib.inflate);
const inflateRaw = promisify(zlib.inflateRaw);
const brotli = promisify(zlib.brotliDecompress);

/** `partial`: only the start of the body was read, so it ends in the middle, and what there is of it is wanted. */
async function decompress(body: Buffer, encoding: string | undefined, maxBytes: number, partial = false) {
    let result = body;
    // Encodings are listed in the order they were applied, so undo them from the end.
    const steps = (encoding ?? "").toLowerCase().split(",").map((value) => value.trim()).filter((value) => value && value !== "identity").reverse();
    try {
        for (const step of steps) {
            const options = { maxOutputLength: maxBytes, ...(partial ? { finishFlush: zlib.constants.Z_SYNC_FLUSH } : {}) };
            if (step === "gzip" || step === "x-gzip") result = await gunzip(result, options);
            else if (step === "deflate") result = await inflate(result, options).catch(() => inflateRaw(result, options));
            else if (step === "br") result = await brotli(result, { maxOutputLength: maxBytes, ...(partial ? { finishFlush: zlib.constants.BROTLI_OPERATION_FLUSH } : {}) });
            else throw new SafeFetchError(`The site sent an unsupported encoding (${step}).`, { transient: false });
        }
    } catch (error) {
        if (error instanceof SafeFetchError) throw error;
        const code = (error as NodeJS.ErrnoException).code;
        throw new SafeFetchError(
            code === "ERR_BUFFER_TOO_LARGE" ? `The response is larger than ${sizeText(maxBytes)}.` : "The site sent a damaged compressed response.",
            { transient: false, cause: error },
        );
    }
    return result;
}

/**
 * GET a user-supplied address safely. Resolves with 2xx and 304 answers; throws
 * UnsafeUrlError for addresses that are not allowed and SafeFetchError for everything else.
 */
export async function safeFetch(input: string, options: SafeFetchOptions = {}): Promise<SafeFetchResponse> {
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
    const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
    const { onlyFirst } = options;
    const headers: Record<string, string> = {
        "user-agent": USER_AGENT,
        "accept-encoding": onlyFirst ? "identity" : "gzip, deflate, br",
        accept: "*/*",
        ...(onlyFirst ? { range: `bytes=0-${onlyFirst - 1}` } : {}),
    };
    for (const [name, value] of Object.entries(options.headers ?? {})) if (value) headers[name.toLowerCase()] = value;

    let url = checkPublicUrl(input);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        for (let redirects = 0; ; redirects++) {
            let response: IncomingMessage;
            try {
                response = await send(url, headers, controller.signal);
            } catch (error) {
                const unsafe = findUnsafe(error);
                if (unsafe) throw unsafe;
                const { message, transient } = networkMessage(error as NodeJS.ErrnoException, url.hostname, timeoutMs);
                throw new SafeFetchError(message, { transient, cause: error });
            }

            const status = response.statusCode ?? 0;
            if ([301, 302, 303, 307, 308].includes(status)) {
                response.resume();
                const location = headerValue(response.headers, "location");
                if (!location) throw new SafeFetchError(`The site redirected (${status}) without saying where to.`, { status, transient: false });
                if (redirects >= maxRedirects) throw new SafeFetchError(`The site redirected more than ${maxRedirects} times.`, { status, transient: false });
                // Every hop is checked again: a public site must not send us into the private network.
                url = checkPublicUrl(new URL(location, url));
                continue;
            }

            const contentType = (headerValue(response.headers, "content-type") ?? "").split(";")[0].trim().toLowerCase();
            if (status === 304) {
                response.resume();
                return { status, url: url.toString(), headers: response.headers, body: Buffer.alloc(0), contentType };
            }
            if (status < 200 || status > 299) {
                response.resume();
                throw new SafeFetchError(statusMessage(status), {
                    status,
                    transient: status === 408 || status === 425 || status === 429 || status >= 500,
                    retryAfterMs: parseRetryAfter(headerValue(response.headers, "retry-after")),
                });
            }

            let raw: Buffer;
            try {
                raw = await (onlyFirst ? readStart(response, onlyFirst) : readBody(response, maxBytes));
            } catch (error) {
                if (error instanceof SafeFetchError) throw error;
                const { message, transient } = networkMessage(error as NodeJS.ErrnoException, url.hostname, timeoutMs);
                throw new SafeFetchError(message, { transient, cause: error });
            }
            const body = await decompress(raw, headerValue(response.headers, "content-encoding"), maxBytes, Boolean(onlyFirst));
            return { status, url: url.toString(), headers: response.headers, body, contentType };
        }
    } finally {
        clearTimeout(timer);
    }
}

/** Text of a response in its declared character set: BOM, then Content-Type, then the XML or HTML declaration. */
export function decodeText(body: Buffer, contentTypeHeader?: string) {
    let charset: string | undefined;
    if (body[0] === 0xef && body[1] === 0xbb && body[2] === 0xbf) charset = "utf-8";
    else if (body[0] === 0xff && body[1] === 0xfe) charset = "utf-16le";
    else if (body[0] === 0xfe && body[1] === 0xff) charset = "utf-16be";
    charset ??= contentTypeHeader?.match(/charset\s*=\s*"?([\w.:-]+)/i)?.[1];
    if (!charset) {
        const head = body.subarray(0, 2048).toString("latin1");
        charset = head.match(/<\?xml[^>]*encoding\s*=\s*["']([\w.:-]+)["']/i)?.[1]
            ?? head.match(/<meta[^>]+charset\s*=\s*["']?([\w.:-]+)/i)?.[1];
    }
    try {
        return new TextDecoder(charset ?? "utf-8").decode(body);
    } catch {
        // An unknown charset name: UTF-8 is the best guess.
        return new TextDecoder("utf-8").decode(body);
    }
}
